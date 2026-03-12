export interface WhatsAppInstance {
    id: number;
    name: string;
    phone: string | null;
    status: 'connecting' | 'open' | 'close';
    qr: string | null;
    created_at: string;
}

export interface Stage {
    id: number;
    name: string;
    color: string;
    sort_order: number;
}

export interface Lead {
    id: number;
    name: string;
    status_id: number;
    contact_id: number;
    whatsapp_instance_id: number;
    value: number;
    created_at: string;
    contact_name?: string;
    contact_phone?: string;
    whatsapp_name?: string;
}

export interface Message {
    id: number;
    lead_id: number;
    whatsapp_instance_id: number;
    text: string;
    sender: 'user' | 'contact';
    timestamp: string;
}

export interface Task {
    id: number;
    title: string;
    description: string | null;
    due_date: string | null;
    completed: boolean;
    lead_id: number | null;
    lead_name?: string;
    created_at: string;
}
