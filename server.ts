import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import path from "path";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";
import Database from "better-sqlite3";
import makeWASocket, { 
    DisconnectReason, 
    useMultiFileAuthState, 
    fetchLatestBaileysVersion,
    makeCacheableSignalKeyStore
} from "@whiskeysockets/baileys";
import pino from "pino";
import fs from "fs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const db = new Database("crm.db");

// Initialize Database
db.exec(`
    CREATE TABLE IF NOT EXISTS whatsapp_instances (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        phone TEXT,
        status TEXT DEFAULT 'close',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS stages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        color TEXT NOT NULL,
        sort_order INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS contacts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT,
        phone TEXT UNIQUE,
        email TEXT
    );

    CREATE TABLE IF NOT EXISTS leads (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        status_id INTEGER,
        contact_id INTEGER,
        whatsapp_instance_id INTEGER,
        value REAL DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(status_id) REFERENCES stages(id),
        FOREIGN KEY(contact_id) REFERENCES contacts(id),
        FOREIGN KEY(whatsapp_instance_id) REFERENCES whatsapp_instances(id)
    );

    CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        lead_id INTEGER,
        whatsapp_instance_id INTEGER,
        text TEXT,
        sender TEXT, -- 'user' or 'contact'
        timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(lead_id) REFERENCES leads(id),
        FOREIGN KEY(whatsapp_instance_id) REFERENCES whatsapp_instances(id)
    );

    CREATE TABLE IF NOT EXISTS tasks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        description TEXT,
        due_date DATETIME,
        completed INTEGER DEFAULT 0,
        lead_id INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(lead_id) REFERENCES leads(id)
    );
`);

// Migrations for existing databases
try {
    db.prepare("ALTER TABLE leads ADD COLUMN whatsapp_instance_id INTEGER").run();
} catch (e) {}
try {
    db.prepare("ALTER TABLE messages ADD COLUMN whatsapp_instance_id INTEGER").run();
} catch (e) {}
try {
    db.prepare("ALTER TABLE leads ADD COLUMN value REAL DEFAULT 0").run();
} catch (e) {}
try {
    db.prepare("ALTER TABLE contacts ADD COLUMN phone TEXT").run();
} catch (e) {}
try {
    db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_contacts_phone ON contacts(phone)").run();
} catch (e) {}

// Seed initial stages if empty
const stageCount = db.prepare("SELECT COUNT(*) as count FROM stages").get() as { count: number };
if (stageCount.count === 0) {
    const insertStage = db.prepare("INSERT INTO stages (name, color, sort_order) VALUES (?, ?, ?)");
    insertStage.run("Novo Lead", "#3b82f6", 1);
    insertStage.run("Qualificação", "#f59e0b", 2);
    insertStage.run("Proposta", "#8b5cf6", 3);
    insertStage.run("Negociação", "#ec4899", 4);
    insertStage.run("Fechado", "#10b981", 5);
}

async function startServer() {
    const app = express();
    const httpServer = createServer(app);
    const io = new Server(httpServer);
    const PORT = 3000;

    app.use(express.json());

    // --- WhatsApp Multi-Instance Logic ---
    const socks = new Map<number, any>();
    const qrCodes = new Map<number, string | null>();

    const logger = pino({ level: 'error' });

    async function connectToWhatsApp(instanceId: number) {
        const authPath = `baileys_auth_info_${instanceId}`;
        const { state, saveCreds } = await useMultiFileAuthState(authPath);
        const { version } = await fetchLatestBaileysVersion();

        const sock = makeWASocket({
            version,
            printQRInTerminal: false,
            auth: {
                creds: state.creds,
                keys: makeCacheableSignalKeyStore(state.keys, logger),
            },
            logger,
            connectTimeoutMs: 60000,
            keepAliveIntervalMs: 30000,
            defaultQueryTimeoutMs: 60000,
            retryRequestDelayMs: 5000,
        });

        socks.set(instanceId, sock);

        sock.ev.on('connection.update', (update: any) => {
            const { connection, lastDisconnect, qr } = update;
            if (qr) {
                qrCodes.set(instanceId, qr);
                io.emit('whatsapp:qr', { instanceId, qr });
            }
            if (connection === 'close') {
                const statusCode = (lastDisconnect?.error as any)?.output?.statusCode;
                const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
                
                console.log(`Connection closed for instance ${instanceId}. Status code: ${statusCode}. Reconnecting: ${shouldReconnect}`);

                db.prepare("UPDATE whatsapp_instances SET status = 'close' WHERE id = ?").run(instanceId);
                io.emit('whatsapp:status', { instanceId, status: 'close' });

                if (shouldReconnect) {
                    // If it's a stream error (515), wait a bit longer before reconnecting
                    const delay = statusCode === 515 ? 15000 : 5000;
                    setTimeout(() => {
                        // Check if we already have a newer socket for this instance before reconnecting
                        if (socks.get(instanceId) === sock) {
                            connectToWhatsApp(instanceId);
                        }
                    }, delay);
                } else {
                    socks.delete(instanceId);
                    qrCodes.delete(instanceId);
                }
            } else if (connection === 'open') {
                qrCodes.delete(instanceId);
                const phone = sock.user?.id.split(':')[0];
                db.prepare("UPDATE whatsapp_instances SET status = 'open', phone = ? WHERE id = ?").run(phone, instanceId);
                io.emit('whatsapp:status', { instanceId, status: 'open', phone });
            }
        });

        sock.ev.on('creds.update', saveCreds);

        sock.ev.on('messages.upsert', async (m: any) => {
            try {
                if (m.type === 'notify') {
                    for (const msg of m.messages) {
                        if (!msg.key.fromMe && msg.message) {
                            const phone = msg.key.remoteJid.split('@')[0];
                            const text = msg.message.conversation || msg.message.extendedTextMessage?.text;

                            if (text) {
                                let contact = db.prepare("SELECT * FROM contacts WHERE phone = ?").get(phone) as any;
                                if (!contact) {
                                    const result = db.prepare("INSERT INTO contacts (phone, name) VALUES (?, ?)").run(phone, msg.pushName || phone);
                                    contact = { id: result.lastInsertRowid, phone, name: msg.pushName || phone };
                                }

                                let lead = db.prepare("SELECT * FROM leads WHERE contact_id = ? AND whatsapp_instance_id = ? ORDER BY created_at DESC LIMIT 1").get(contact.id, instanceId) as any;
                                if (!lead) {
                                    const result = db.prepare("INSERT INTO leads (name, status_id, contact_id, whatsapp_instance_id) VALUES (?, ?, ?, ?)").run(`Lead ${contact.name}`, 1, contact.id, instanceId);
                                    lead = { id: result.lastInsertRowid };
                                }

                                db.prepare("INSERT INTO messages (lead_id, whatsapp_instance_id, text, sender) VALUES (?, ?, ?, ?)").run(lead.id, instanceId, text, 'contact');
                                
                                io.emit('whatsapp:message', { instanceId, leadId: lead.id, text, sender: 'contact', timestamp: new Date() });
                                io.emit('leads:update');
                            }
                        }
                    }
                }
            } catch (err) {
                console.error(`Error processing messages for instance ${instanceId}:`, err);
            }
        });
    }

    // Initialize existing instances
    const instances = db.prepare("SELECT * FROM whatsapp_instances").all() as any[];
    for (const inst of instances) {
        connectToWhatsApp(inst.id);
    }

    // --- API Routes ---

    app.get("/api/whatsapp/instances", (req, res) => {
        const instances = db.prepare("SELECT * FROM whatsapp_instances").all() as any[];
        const result = instances.map(inst => ({
            ...inst,
            qr: qrCodes.get(inst.id) || null
        }));
        res.json(result);
    });

    app.post("/api/whatsapp/instances", (req, res) => {
        const { name } = req.body;
        const result = db.prepare("INSERT INTO whatsapp_instances (name) VALUES (?)").run(name);
        const instanceId = result.lastInsertRowid as number;
        connectToWhatsApp(instanceId);
        res.json({ id: instanceId });
    });

    app.delete("/api/whatsapp/instances/:id", (req, res) => {
        const { id } = req.params;
        const instanceId = parseInt(id);
        const sock = socks.get(instanceId);
        if (sock) {
            sock.logout();
            socks.delete(instanceId);
        }
        db.prepare("DELETE FROM whatsapp_instances WHERE id = ?").run(instanceId);
        // Also delete auth folder
        const authPath = `baileys_auth_info_${instanceId}`;
        if (fs.existsSync(authPath)) {
            fs.rmSync(authPath, { recursive: true, force: true });
        }
        res.json({ success: true });
    });

    app.get("/api/stages", (req, res) => {
        const stages = db.prepare("SELECT * FROM stages ORDER BY sort_order").all();
        res.json(stages);
    });

    app.patch("/api/stages/:id", (req, res) => {
        const { id } = req.params;
        const { name, color } = req.body;
        if (name !== undefined && color !== undefined) {
            db.prepare("UPDATE stages SET name = ?, color = ? WHERE id = ?").run(name, color, id);
        } else if (name !== undefined) {
            db.prepare("UPDATE stages SET name = ? WHERE id = ?").run(name, id);
        } else if (color !== undefined) {
            db.prepare("UPDATE stages SET color = ? WHERE id = ?").run(color, id);
        }
        res.json({ success: true });
        io.emit('leads:update'); // Refresh UI
    });

    app.post("/api/stages/reorder", (req, res) => {
        const { orders } = req.body; // Array of { id, sort_order }
        const update = db.prepare("UPDATE stages SET sort_order = ? WHERE id = ?");
        const transaction = db.transaction((data) => {
            for (const item of data) {
                update.run(item.sort_order, item.id);
            }
        });
        transaction(orders);
        res.json({ success: true });
        io.emit('leads:update');
    });

    app.get("/api/leads", (req, res) => {
        const leads = db.prepare(`
            SELECT l.*, c.name as contact_name, c.phone as contact_phone, w.name as whatsapp_name
            FROM leads l 
            LEFT JOIN contacts c ON l.contact_id = c.id
            LEFT JOIN whatsapp_instances w ON l.whatsapp_instance_id = w.id
            ORDER BY l.created_at DESC
        `).all();
        res.json(leads);
    });

    app.post("/api/leads", (req, res) => {
        const { name, status_id, value, whatsapp_instance_id, contact_name, contact_phone } = req.body;
        
        // Phone number validation
        if (contact_phone && !/^[0-9]{10,15}$/.test(contact_phone)) {
            return res.status(400).json({ error: "Número de telefone inválido. Use apenas dígitos (10 a 15 caracteres)." });
        }

        let contactId = req.body.contact_id;

        if (!contactId && contact_phone) {
            // Try to find contact by phone
            let contact = db.prepare("SELECT id FROM contacts WHERE phone = ?").get(contact_phone) as any;
            if (!contact) {
                const result = db.prepare("INSERT INTO contacts (name, phone) VALUES (?, ?)").run(contact_name || contact_phone, contact_phone);
                contactId = result.lastInsertRowid;
            } else {
                contactId = contact.id;
            }
        }

        const result = db.prepare("INSERT INTO leads (name, status_id, contact_id, value, whatsapp_instance_id) VALUES (?, ?, ?, ?, ?)").run(name, status_id, contactId, value, whatsapp_instance_id);
        res.json({ id: result.lastInsertRowid });
        io.emit('leads:update');
    });

    app.patch("/api/leads/:id", (req, res) => {
        const { id } = req.params;
        const { status_id, value, name, whatsapp_instance_id } = req.body;
        
        if (status_id !== undefined) db.prepare("UPDATE leads SET status_id = ? WHERE id = ?").run(status_id, id);
        if (value !== undefined) db.prepare("UPDATE leads SET value = ? WHERE id = ?").run(value, id);
        if (name !== undefined) db.prepare("UPDATE leads SET name = ? WHERE id = ?").run(name, id);
        if (whatsapp_instance_id !== undefined) db.prepare("UPDATE leads SET whatsapp_instance_id = ? WHERE id = ?").run(whatsapp_instance_id, id);

        res.json({ success: true });
        io.emit('leads:update');
    });

    app.get("/api/leads/:id/messages", (req, res) => {
        const messages = db.prepare("SELECT * FROM messages WHERE lead_id = ? ORDER BY timestamp ASC").all(req.params.id);
        res.json(messages);
    });

    app.post("/api/leads/:id/messages", async (req, res) => {
        const { id } = req.params;
        const { text } = req.body;

        const lead = db.prepare("SELECT l.*, c.phone FROM leads l JOIN contacts c ON l.contact_id = c.id WHERE l.id = ?").get(id) as any;
        
        if (lead && lead.whatsapp_instance_id) {
            const sock = socks.get(lead.whatsapp_instance_id);
            if (sock && sock.user) {
                try {
                    await sock.sendMessage(`${lead.phone}@s.whatsapp.net`, { text });
                    db.prepare("INSERT INTO messages (lead_id, whatsapp_instance_id, text, sender) VALUES (?, ?, ?, ?)").run(id, lead.whatsapp_instance_id, text, 'user');
                    res.json({ success: true });
                    io.emit('whatsapp:message', { instanceId: lead.whatsapp_instance_id, leadId: id, text, sender: 'user', timestamp: new Date() });
                } catch (err) {
                    res.status(500).json({ error: "Failed to send message" });
                }
            } else {
                res.status(400).json({ error: "WhatsApp instance not connected" });
            }
        } else {
            res.status(400).json({ error: "Lead not found or not associated with a WhatsApp instance" });
        }
    });

    // --- Tasks API ---
    app.get("/api/tasks", (req, res) => {
        const tasks = db.prepare(`
            SELECT t.*, l.name as lead_name 
            FROM tasks t 
            LEFT JOIN leads l ON t.lead_id = l.id 
            ORDER BY t.completed ASC, t.due_date ASC
        `).all();
        res.json(tasks);
    });

    app.post("/api/tasks", (req, res) => {
        const { title, description, due_date, lead_id } = req.body;
        const result = db.prepare("INSERT INTO tasks (title, description, due_date, lead_id) VALUES (?, ?, ?, ?)")
            .run(title, description, due_date, lead_id);
        const newTask = db.prepare("SELECT * FROM tasks WHERE id = ?").get(result.lastInsertRowid);
        io.emit("task:created", newTask);
        res.json(newTask);
    });

    app.patch("/api/tasks/:id", (req, res) => {
        const { completed, title, description, due_date } = req.body;
        const current = db.prepare("SELECT * FROM tasks WHERE id = ?").get(req.params.id) as any;
        
        db.prepare(`
            UPDATE tasks 
            SET completed = ?, title = ?, description = ?, due_date = ? 
            WHERE id = ?
        `).run(
            completed !== undefined ? (completed ? 1 : 0) : current.completed,
            title !== undefined ? title : current.title,
            description !== undefined ? description : current.description,
            due_date !== undefined ? due_date : current.due_date,
            req.params.id
        );
        
        const updatedTask = db.prepare("SELECT * FROM tasks WHERE id = ?").get(req.params.id);
        io.emit("task:updated", updatedTask);
        res.json(updatedTask);
    });

    app.delete("/api/tasks/:id", (req, res) => {
        db.prepare("DELETE FROM tasks WHERE id = ?").run(req.params.id);
        io.emit("task:deleted", req.params.id);
        res.sendStatus(200);
    });

    // Error handler for API routes
    app.use('/api', (err: any, req: any, res: any, next: any) => {
        console.error('API Error:', err);
        res.status(500).json({ error: err.message || 'Internal Server Error' });
    });

    // --- Vite Setup ---
    if (process.env.NODE_ENV !== "production") {
        const vite = await createViteServer({
            server: { middlewareMode: true },
            appType: "spa",
        });
        app.use(vite.middlewares);
    } else {
        const distPath = path.join(process.cwd(), "dist");
        app.use(express.static(distPath));
        app.get("*", (req, res) => {
            res.sendFile(path.join(distPath, "index.html"));
        });
    }

    process.on('uncaughtException', (err) => {
        console.error('Uncaught Exception:', err);
    });
    process.on('unhandledRejection', (reason, promise) => {
        console.error('Unhandled Rejection at:', promise, 'reason:', reason);
    });

    httpServer.listen(PORT, "0.0.0.0", () => {
        console.log(`Server running on http://localhost:${PORT}`);
    });
}

startServer();
