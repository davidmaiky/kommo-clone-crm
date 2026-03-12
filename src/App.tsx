import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
    LayoutDashboard, 
    MessageSquare, 
    Users, 
    Settings, 
    Plus, 
    Search, 
    MoreHorizontal,
    Send,
    QrCode,
    CheckCircle2,
    XCircle,
    Loader2,
    DollarSign,
    Phone,
    Trash2,
    Smartphone,
    GripVertical,
    Calendar,
    CheckSquare,
    Clock,
    Check,
    Palette,
    Edit2,
    ChevronLeft
} from 'lucide-react';
import { io } from 'socket.io-client';
import { QRCodeSVG } from 'qrcode.react';
import { format } from 'date-fns';
import { cn } from './lib/utils';
import { 
    DndContext, 
    closestCenter,
    KeyboardSensor,
    PointerSensor,
    useSensor,
    useSensors,
    DragEndEvent,
    useDroppable
} from '@dnd-kit/core';
import {
    arrayMove,
    SortableContext,
    sortableKeyboardCoordinates,
    verticalListSortingStrategy,
    useSortable
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Stage, Lead, Message, WhatsAppInstance, Task } from './types';

const socket = io();

// --- Components ---

interface LeadCardProps {
    lead: Lead;
    onClick: () => void;
}

const LeadCard: React.FC<LeadCardProps> = ({ lead, onClick }) => {
    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        transition,
        isDragging
    } = useSortable({ 
        id: `lead-${lead.id}`,
        data: {
            type: 'lead',
            lead
        }
    });

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : 1,
        zIndex: isDragging ? 100 : 'auto'
    };

    return (
        <div 
            ref={setNodeRef}
            style={style}
            {...attributes}
            {...listeners}
            onClick={onClick}
            className="bg-white p-4 rounded-xl shadow-sm border border-gray-200 cursor-grab active:cursor-grabbing hover:shadow-md transition-shadow group"
        >
            <div className="flex justify-between items-start mb-2">
                <h4 className="font-semibold text-sm group-hover:text-blue-600 transition-colors">{lead.name}</h4>
                <span className="text-xs font-bold text-green-600">R$ {lead.value.toLocaleString()}</span>
            </div>
            <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2 text-xs text-gray-500">
                    <Users size={12} />
                    <span>{lead.contact_name}</span>
                </div>
                <div className="flex items-center gap-2 text-[10px] text-blue-500 font-medium">
                    <Smartphone size={10} />
                    <span>{lead.whatsapp_name}</span>
                </div>
            </div>
            <div className="mt-3 pt-3 border-t border-gray-100 flex justify-between items-center">
                <span className="text-[10px] text-gray-400">{format(new Date(lead.created_at), 'dd MMM')}</span>
                <div className="flex -space-x-2">
                    <div className="w-6 h-6 rounded-full bg-blue-100 border-2 border-white flex items-center justify-center text-[10px] font-bold text-blue-600">
                        {lead.contact_name?.[0]}
                    </div>
                </div>
            </div>
        </div>
    );
};

interface StageColumnProps {
    stage: Stage;
    leads: Lead[];
    onLeadClick: (id: number) => void;
}

const StageColumn: React.FC<StageColumnProps> = ({ stage, leads, onLeadClick }) => {
    const { setNodeRef, isOver } = useDroppable({
        id: `stage-${stage.id}`,
        data: {
            type: 'stage',
            stageId: stage.id
        }
    });

    return (
        <div className="w-72 flex flex-col gap-4">
            <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                    <div className="w-3 h-3 rounded-full" style={{ backgroundColor: stage.color }} />
                    <h3 className="font-semibold text-sm uppercase tracking-wider text-gray-500">{stage.name}</h3>
                    <span className="bg-gray-200 text-gray-600 text-[10px] px-1.5 py-0.5 rounded-md font-bold">
                        {leads.length}
                    </span>
                </div>
                <MoreHorizontal size={16} className="text-gray-400 cursor-pointer" />
            </div>
            
            <div 
                ref={setNodeRef}
                className={cn(
                    "flex-1 bg-gray-100/50 rounded-xl p-2 flex flex-col gap-3 overflow-y-auto transition-colors",
                    isOver && "bg-blue-50 ring-2 ring-blue-200 ring-inset"
                )}
            >
                <SortableContext 
                    items={leads.map(l => `lead-${l.id}`)}
                    strategy={verticalListSortingStrategy}
                >
                    {leads.map(lead => (
                        <LeadCard 
                            key={lead.id} 
                            lead={lead} 
                            onClick={() => onLeadClick(lead.id)} 
                        />
                    ))}
                </SortableContext>
                {leads.length === 0 && (
                    <div className="flex-1 flex items-center justify-center border-2 border-dashed border-gray-200 rounded-xl p-8 text-gray-400 text-xs text-center">
                        Arraste leads para cá
                    </div>
                )}
            </div>
        </div>
    );
};

interface SortableStageItemProps {
    stage: Stage;
    editingStageId: number | null;
    editingStageName: string;
    editingStageColor: string;
    setEditingStageName: (name: string) => void;
    setEditingStageColor: (color: string) => void;
    setEditingStageId: (id: number | null) => void;
    updateStage: (id: number) => Promise<void> | void;
}

const SortableStageItem: React.FC<SortableStageItemProps> = ({ 
    stage, 
    editingStageId, 
    editingStageName, 
    editingStageColor,
    setEditingStageName, 
    setEditingStageColor,
    setEditingStageId, 
    updateStage 
}) => {
    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        transition,
        isDragging
    } = useSortable({ id: stage.id });

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
        zIndex: isDragging ? 50 : 'auto',
        opacity: isDragging ? 0.5 : 1
    };

    return (
        <div 
            ref={setNodeRef} 
            style={style} 
            className={`flex items-center justify-between p-3 bg-gray-50 rounded-lg border border-gray-100 ${isDragging ? 'shadow-lg ring-2 ring-blue-500' : ''}`}
        >
            <div className="flex items-center gap-3 flex-1">
                <div {...attributes} {...listeners} className="cursor-grab active:cursor-grabbing p-1 text-gray-400 hover:text-gray-600">
                    <GripVertical size={16} />
                </div>
                <div className="w-4 h-4 rounded-full shrink-0" style={{ backgroundColor: stage.color }} />
                {editingStageId === stage.id ? (
                    <div className="flex items-center gap-3 flex-1">
                        <div className="flex items-center gap-2 flex-1">
                            <input 
                                type="color"
                                value={editingStageColor}
                                onChange={(e) => setEditingStageColor(e.target.value)}
                                className="w-8 h-8 rounded cursor-pointer border-none bg-transparent"
                            />
                            <input 
                                type="text"
                                value={editingStageName}
                                onChange={(e) => setEditingStageName(e.target.value)}
                                className="flex-1 bg-white border border-blue-300 rounded px-2 py-1 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                                autoFocus
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') updateStage(stage.id);
                                    if (e.key === 'Escape') setEditingStageId(null);
                                }}
                            />
                        </div>
                        <div className="flex items-center gap-2">
                            <button 
                                onClick={() => updateStage(stage.id)}
                                className="text-green-600 hover:text-green-700 font-bold text-xs"
                            >
                                Salvar
                            </button>
                            <button 
                                onClick={() => setEditingStageId(null)}
                                className="text-gray-400 hover:text-gray-600 text-xs"
                            >
                                Cancelar
                            </button>
                        </div>
                    </div>
                ) : (
                    <span className="font-medium">{stage.name}</span>
                )}
            </div>
            {editingStageId !== stage.id && (
                <button 
                    onClick={() => {
                        setEditingStageId(stage.id);
                        setEditingStageName(stage.name);
                        setEditingStageColor(stage.color);
                    }}
                    className="p-1 text-gray-400 hover:text-blue-600 transition-colors"
                >
                    <Edit2 size={16} />
                </button>
            )}
        </div>
    );
}

export default function App() {
    const [activeTab, setActiveTab] = useState<'leads' | 'chat' | 'settings' | 'contacts' | 'tasks'>('leads');
    const [stages, setStages] = useState<Stage[]>([]);
    const [leads, setLeads] = useState<Lead[]>([]);
    const [tasks, setTasks] = useState<Task[]>([]);
    const [whatsappInstances, setWhatsappInstances] = useState<WhatsAppInstance[]>([]);
    const [selectedLeadId, setSelectedLeadId] = useState<number | null>(null);
    const [messages, setMessages] = useState<Message[]>([]);
    const [newMessage, setNewMessage] = useState('');
    const [isAddingLead, setIsAddingLead] = useState(false);
    const [isAddingTask, setIsAddingTask] = useState(false);
    const [isAddingInstance, setIsAddingInstance] = useState(false);
    const [editingStageId, setEditingStageId] = useState<number | null>(null);
    const [editingStageName, setEditingStageName] = useState('');
    const [editingStageColor, setEditingStageColor] = useState('');

    const [newTaskData, setNewTaskData] = useState({
        title: '',
        description: '',
        due_date: '',
        lead_id: '' as string | number
    });
    const chatContainerRef = useRef<HTMLDivElement>(null);

    const scrollToBottom = () => {
        if (chatContainerRef.current) {
            chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
        }
    };

    useEffect(() => {
        scrollToBottom();
    }, [messages]);

    const sensors = useSensors(
        useSensor(PointerSensor),
        useSensor(KeyboardSensor, {
            coordinateGetter: sortableKeyboardCoordinates,
        })
    );

    useEffect(() => {
        fetchData();

        socket.on('whatsapp:qr', ({ instanceId, qr }) => {
            setWhatsappInstances(prev => prev.map(inst => inst.id === instanceId ? { ...inst, qr } : inst));
        });
        socket.on('whatsapp:status', ({ instanceId, status, phone }) => {
            setWhatsappInstances(prev => prev.map(inst => inst.id === instanceId ? { ...inst, status, phone: phone || inst.phone, qr: null } : inst));
        });
        socket.on('whatsapp:message', (msg) => {
            if (selectedLeadId === msg.leadId) {
                setMessages(prev => [...prev, msg]);
            }
            fetchLeads();
        });
        socket.on('leads:update', fetchLeads);
        socket.on('task:created', (task) => setTasks(prev => [...prev, task]));
        socket.on('task:updated', (updatedTask) => {
            setTasks(prev => prev.map(t => t.id === updatedTask.id ? updatedTask : t));
        });
        socket.on('task:deleted', (id) => {
            setTasks(prev => prev.filter(t => t.id !== parseInt(id)));
        });

        return () => {
            socket.off('whatsapp:qr');
            socket.off('whatsapp:status');
            socket.off('whatsapp:message');
            socket.off('leads:update');
            socket.off('task:created');
            socket.off('task:updated');
            socket.off('task:deleted');
        };
    }, [selectedLeadId]);

    const fetchData = async () => {
        try {
            const [stagesRes, leadsRes, instancesRes, tasksRes] = await Promise.all([
                fetch('/api/stages'),
                fetch('/api/leads'),
                fetch('/api/whatsapp/instances'),
                fetch('/api/tasks')
            ]);
            
            const stagesData = await stagesRes.json().catch(() => []);
            const leadsData = await leadsRes.json().catch(() => []);
            const instancesData = await instancesRes.json().catch(() => []);
            const tasksData = await tasksRes.json().catch(() => []);
            
            setStages(Array.isArray(stagesData) ? stagesData : []);
            setLeads(Array.isArray(leadsData) ? leadsData : []);
            setWhatsappInstances(Array.isArray(instancesData) ? instancesData : []);
            setTasks(Array.isArray(tasksData) ? tasksData : []);
        } catch (error) {
            console.error('Error fetching data:', error);
        }
    };

    const fetchLeads = async () => {
        try {
            const res = await fetch('/api/leads');
            const data = await res.json();
            setLeads(Array.isArray(data) ? data : []);
        } catch (error) {
            console.error('Error fetching leads:', error);
        }
    };

    const fetchMessages = async (leadId: number) => {
        try {
            const res = await fetch(`/api/leads/${leadId}/messages`);
            const data = await res.json();
            setMessages(Array.isArray(data) ? data : []);
        } catch (error) {
            console.error('Error fetching messages:', error);
        }
    };

    useEffect(() => {
        if (selectedLeadId) {
            fetchMessages(selectedLeadId);
        }
    }, [selectedLeadId]);

    const handleSendMessage = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!newMessage.trim() || !selectedLeadId) return;

        const res = await fetch(`/api/leads/${selectedLeadId}/messages`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: newMessage })
        });

        if (res.ok) {
            setNewMessage('');
        }
    };

    const updateLeadStatus = async (leadId: number, statusId: number) => {
        await fetch(`/api/leads/${leadId}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status_id: statusId })
        });
    };

    const deleteInstance = async (id: number) => {
        if (!confirm('Tem certeza que deseja remover esta conta?')) return;
        await fetch(`/api/whatsapp/instances/${id}`, { method: 'DELETE' });
        setWhatsappInstances(prev => prev.filter(i => i.id !== id));
    };

    const updateStage = async (id: number) => {
        if (!editingStageName.trim()) return;
        await fetch(`/api/stages/${id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
                name: editingStageName,
                color: editingStageColor
            })
        });
        setEditingStageId(null);
        fetchData();
    };

    const toggleTask = async (id: number, completed: boolean) => {
        try {
            await fetch(`/api/tasks/${id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ completed: !completed })
            });
        } catch (err) {
            console.error('Error toggling task:', err);
        }
    };

    const deleteTask = async (id: number) => {
        if (!confirm('Tem certeza que deseja excluir esta tarefa?')) return;
        try {
            await fetch(`/api/tasks/${id}`, { method: 'DELETE' });
        } catch (err) {
            console.error('Error deleting task:', err);
        }
    };

    const handleCreateTask = async (e: React.FormEvent) => {
        e.preventDefault();
        try {
            await fetch('/api/tasks', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ...newTaskData,
                    lead_id: newTaskData.lead_id || null
                })
            });
            setIsAddingTask(false);
            setNewTaskData({ title: '', description: '', due_date: '', lead_id: '' });
        } catch (err) {
            console.error('Error creating task:', err);
        }
    };

    const handleDragEnd = async (event: DragEndEvent) => {
        const { active, over } = event;
        if (!over) return;

        // Handle Stage Reordering
        if (active.id.toString().startsWith('stage-') || typeof active.id === 'number') {
            const activeId = typeof active.id === 'number' ? active.id : parseInt(active.id.toString().replace('stage-', ''));
            const overId = typeof over.id === 'number' ? over.id : parseInt(over.id.toString().replace('stage-', ''));

            if (activeId !== overId) {
                const oldIndex = stages.findIndex((s) => s.id === activeId);
                const newIndex = stages.findIndex((s) => s.id === overId);

                if (oldIndex !== -1 && newIndex !== -1) {
                    const newStages = arrayMove(stages, oldIndex, newIndex);
                    setStages(newStages);

                    const orders = newStages.map((stage: Stage, index: number) => ({
                        id: stage.id,
                        sort_order: index + 1
                    }));

                    await fetch('/api/stages/reorder', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ orders })
                    });
                }
            }
            return;
        }

        // Handle Lead Movement
        if (active.id.toString().startsWith('lead-')) {
            const leadId = parseInt(active.id.toString().replace('lead-', ''));
            let targetStageId: number | null = null;

            // If dropped over a stage column
            if (over.id.toString().startsWith('stage-')) {
                targetStageId = parseInt(over.id.toString().replace('stage-', ''));
            } 
            // If dropped over another lead
            else if (over.id.toString().startsWith('lead-')) {
                const overLeadId = parseInt(over.id.toString().replace('lead-', ''));
                const overLead = leads.find(l => l.id === overLeadId);
                if (overLead) {
                    targetStageId = overLead.status_id;
                }
            }

            if (targetStageId !== null) {
                const lead = leads.find(l => l.id === leadId);
                if (lead && lead.status_id !== targetStageId) {
                    // Optimistic update
                    setLeads(prev => prev.map(l => l.id === leadId ? { ...l, status_id: targetStageId! } : l));
                    
                    await fetch(`/api/leads/${leadId}`, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ status_id: targetStageId })
                    });
                }
            }
        }
    };

    const selectedLead = useMemo(() => leads.find(l => l.id === selectedLeadId), [leads, selectedLeadId]);

    const connectedInstances = whatsappInstances.filter(i => i.status === 'open');

    return (
        <div className="flex h-screen bg-[#F5F7F9] font-sans text-[#1C1C1C]">
            {/* Sidebar */}
            <aside className="w-20 bg-[#2C3E50] flex flex-col items-center py-6 gap-8 text-white/70">
                <div className="w-10 h-10 bg-blue-500 rounded-lg flex items-center justify-center text-white font-bold text-xl">
                    K
                </div>
                <nav className="flex flex-col gap-6">
                    <button 
                        onClick={() => setActiveTab('leads')}
                        className={cn("p-3 rounded-xl transition-all hover:bg-white/10", activeTab === 'leads' && "bg-white/10 text-white shadow-lg")}
                    >
                        <LayoutDashboard size={24} />
                    </button>
                    <button 
                        onClick={() => setActiveTab('chat')}
                        className={cn("p-3 rounded-xl transition-all hover:bg-white/10", activeTab === 'chat' && "bg-white/10 text-white shadow-lg")}
                    >
                        <MessageSquare size={24} />
                    </button>
                    <button 
                        onClick={() => setActiveTab('contacts')}
                        className={cn("p-3 rounded-xl transition-all hover:bg-white/10", activeTab === 'contacts' && "bg-white/10 text-white shadow-lg")}
                    >
                        <Users size={24} />
                    </button>
                    <button 
                        onClick={() => setActiveTab('tasks')}
                        className={cn("p-3 rounded-xl transition-all hover:bg-white/10", activeTab === 'tasks' && "bg-white/10 text-white shadow-lg")}
                    >
                        <CheckSquare size={24} />
                    </button>
                    <button 
                        onClick={() => setActiveTab('settings')}
                        className={cn("p-3 rounded-xl transition-all hover:bg-white/10", activeTab === 'settings' && "bg-white/10 text-white shadow-lg")}
                    >
                        <Settings size={24} />
                    </button>
                </nav>
            </aside>

            {/* Main Content */}
            <main className="flex-1 flex flex-col overflow-hidden">
                {/* Header */}
                <header className="h-16 bg-white border-b border-gray-200 flex items-center justify-between px-6">
                    <div className="flex items-center gap-4">
                        <h1 className="text-xl font-semibold">
                            {activeTab === 'leads' ? 'Pipeline de Vendas' : activeTab === 'chat' ? 'Mensagens' : activeTab === 'contacts' ? 'Contatos' : activeTab === 'tasks' ? 'Tarefas' : 'Configurações'}
                        </h1>
                        <div className="relative">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                            <input 
                                type="text" 
                                placeholder="Pesquisar..." 
                                className="pl-10 pr-4 py-1.5 bg-gray-100 border-none rounded-lg text-sm focus:ring-2 focus:ring-blue-500 w-64"
                            />
                        </div>
                    </div>
                    <div className="flex items-center gap-4">
                        <div className="hidden md:flex flex-col items-end mr-4">
                            <span className="text-[10px] uppercase font-bold text-gray-400">Valor Total</span>
                            <span className="text-sm font-bold text-green-600">
                                R$ {leads.reduce((acc, l) => acc + (l.value || 0), 0).toLocaleString()}
                            </span>
                        </div>
                        <button 
                            onClick={fetchData}
                            className="p-2 text-gray-400 hover:text-gray-600 transition-colors"
                            title="Atualizar"
                        >
                            <Loader2 size={18} className={cn(leads.length === 0 && "animate-spin")} />
                        </button>
                        <div className="flex items-center -space-x-2">
                            {whatsappInstances.map(inst => (
                                <div 
                                    key={inst.id}
                                    title={`${inst.name}: ${inst.status}`}
                                    className={cn(
                                        "w-8 h-8 rounded-full border-2 border-white flex items-center justify-center text-[10px] font-bold text-white",
                                        inst.status === 'open' ? "bg-green-500" : "bg-red-500"
                                    )}
                                >
                                    {inst.name[0]}
                                </div>
                            ))}
                        </div>
                        <button 
                            onClick={() => activeTab === 'tasks' ? setIsAddingTask(true) : setIsAddingLead(true)}
                            className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-2 transition-colors"
                        >
                            <Plus size={18} /> {activeTab === 'tasks' ? 'Nova Tarefa' : 'Novo Lead'}
                        </button>
                    </div>
                </header>

                {/* Content Area */}
                <div className="flex-1 overflow-x-auto p-6">
                    {activeTab === 'leads' && (
                        <DndContext 
                            sensors={sensors}
                            collisionDetection={closestCenter}
                            onDragEnd={handleDragEnd}
                        >
                            <div className="flex gap-6 h-full min-w-max">
                                {stages.map(stage => (
                                    <StageColumn 
                                        key={stage.id} 
                                        stage={stage} 
                                        leads={leads.filter(l => l.status_id === stage.id)}
                                        onLeadClick={(id) => { setSelectedLeadId(id); setActiveTab('chat'); }}
                                    />
                                ))}
                            </div>
                        </DndContext>
                    )}
                    {activeTab === 'chat' && (
                        <div className="h-full flex bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden relative">
                            {/* Chat List */}
                            <div className={cn(
                                "w-full lg:w-80 border-r border-gray-200 flex flex-col transition-all duration-300",
                                selectedLeadId && "hidden lg:flex"
                            )}>
                                <div className="p-4 border-b border-gray-200 flex justify-between items-center">
                                    <h2 className="font-semibold">Conversas</h2>
                                    <div className="lg:hidden">
                                        <Search size={18} className="text-gray-400" />
                                    </div>
                                </div>
                                <div className="flex-1 overflow-y-auto">
                                    {leads.length === 0 ? (
                                        <div className="p-8 text-center text-gray-400">
                                            <MessageSquare size={48} className="mx-auto mb-2 opacity-20" />
                                            <p className="text-sm">Nenhuma conversa encontrada</p>
                                        </div>
                                    ) : (
                                        leads.map(lead => (
                                            <div 
                                                key={lead.id}
                                                onClick={() => setSelectedLeadId(lead.id)}
                                                className={cn(
                                                    "p-4 flex flex-col gap-1 cursor-pointer hover:bg-gray-50 transition-colors border-b border-gray-100",
                                                    selectedLeadId === lead.id && "bg-blue-50 border-l-4 border-blue-500"
                                                )}
                                            >
                                                <div className="flex items-center gap-3">
                                                    <div className="w-10 h-10 rounded-full bg-gray-200 flex items-center justify-center text-gray-500 font-bold shrink-0">
                                                        {lead.contact_name?.[0]}
                                                    </div>
                                                    <div className="flex-1 min-w-0">
                                                        <div className="flex justify-between items-baseline">
                                                            <h4 className="font-semibold text-sm truncate">{lead.contact_name}</h4>
                                                            <span className="text-[10px] text-gray-400">
                                                                {format(new Date(lead.created_at), 'HH:mm')}
                                                            </span>
                                                        </div>
                                                        <p className="text-xs text-gray-500 truncate">{lead.contact_phone}</p>
                                                        <p className="text-[10px] text-gray-400 truncate italic">{lead.name}</p>
                                                    </div>
                                                </div>
                                                <div className="pl-13 text-[10px] text-blue-500 font-medium flex items-center gap-1 mt-1">
                                                    <Smartphone size={10} /> {lead.whatsapp_name}
                                                </div>
                                            </div>
                                        ))
                                    )}
                                </div>
                            </div>

                            {/* Chat Window */}
                            <div className={cn(
                                "flex-1 flex flex-col transition-all duration-300",
                                !selectedLeadId && "hidden lg:flex"
                            )}>
                                {selectedLead ? (
                                    <>
                                        <div className="p-4 border-b border-gray-200 flex items-center justify-between bg-white z-10">
                                            <div className="flex items-center gap-3">
                                                <button 
                                                    onClick={() => setSelectedLeadId(null)}
                                                    className="lg:hidden p-2 -ml-2 text-gray-400 hover:text-gray-600"
                                                >
                                                    <ChevronLeft size={24} />
                                                </button>
                                                <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center text-blue-600 font-bold">
                                                    {selectedLead.contact_name?.[0]}
                                                </div>
                                                <div>
                                                    <h3 className="font-semibold text-sm">{selectedLead.contact_name}</h3>
                                                    <div className="flex items-center gap-2">
                                                        <p className="text-xs text-green-500 flex items-center gap-1">
                                                            <span className="w-2 h-2 rounded-full bg-green-500" /> Online
                                                        </p>
                                                        <span className="text-[10px] text-gray-400">•</span>
                                                        <p className="text-[10px] text-blue-500 font-medium flex items-center gap-1">
                                                            <Smartphone size={10} /> {selectedLead.whatsapp_name}
                                                        </p>
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-4 text-gray-400">
                                                <Phone size={20} className="cursor-pointer hover:text-gray-600 hidden sm:block" />
                                                <MoreHorizontal size={20} className="cursor-pointer hover:text-gray-600" />
                                            </div>
                                        </div>

                                        <div 
                                            ref={chatContainerRef}
                                            className="flex-1 overflow-y-auto p-4 md:p-6 flex flex-col gap-4 bg-[#F0F2F5]"
                                        >
                                            {messages.map(msg => (
                                                <div 
                                                    key={msg.id}
                                                    className={cn(
                                                        "max-w-[85%] md:max-w-[70%] p-3 rounded-2xl text-sm shadow-sm",
                                                        msg.sender === 'user' 
                                                            ? "self-end bg-[#D9FDD3] text-[#111B21] rounded-tr-none" 
                                                            : "self-start bg-white text-[#111B21] rounded-tl-none"
                                                    )}
                                                >
                                                    <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                                                    <span className="text-[10px] text-gray-400 mt-1 block text-right">
                                                        {format(new Date(msg.timestamp), 'HH:mm')}
                                                    </span>
                                                </div>
                                            ))}
                                        </div>

                                        <form onSubmit={handleSendMessage} className="p-4 bg-white border-t border-gray-200 flex items-center gap-3">
                                            <input 
                                                type="text" 
                                                value={newMessage}
                                                onChange={(e) => setNewMessage(e.target.value)}
                                                placeholder="Digite uma mensagem..." 
                                                className="flex-1 bg-gray-100 border-none rounded-full px-4 md:px-6 py-2.5 text-sm focus:ring-2 focus:ring-blue-500"
                                            />
                                            <button 
                                                type="submit"
                                                disabled={!newMessage.trim()}
                                                className="w-10 h-10 bg-blue-600 rounded-full flex items-center justify-center text-white hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                            >
                                                <Send size={18} />
                                            </button>
                                        </form>
                                    </>
                                ) : (
                                    <div className="flex-1 flex flex-col items-center justify-center text-gray-400 gap-4 bg-gray-50">
                                        <div className="w-20 h-20 bg-white rounded-full flex items-center justify-center shadow-sm">
                                            <MessageSquare size={40} strokeWidth={1} className="text-gray-300" />
                                        </div>
                                        <p className="text-sm font-medium">Selecione uma conversa para começar</p>
                                    </div>
                                )}
                            </div>

                            {/* Lead Info Sidebar */}
                            {selectedLead && (
                                <div className="hidden xl:flex w-80 border-l border-gray-200 p-6 flex-col gap-8 bg-white overflow-y-auto">
                                    <div>
                                        <h3 className="font-bold text-lg mb-4">Detalhes do Lead</h3>
                                        <div className="space-y-4">
                                            <div className="flex flex-col gap-1">
                                                <label className="text-[10px] uppercase font-bold text-gray-400">Nome do Lead</label>
                                                <p className="font-medium">{selectedLead.name}</p>
                                            </div>
                                            <div className="flex flex-col gap-1">
                                                <label className="text-[10px] uppercase font-bold text-gray-400">Valor</label>
                                                <p className="text-green-600 font-bold text-xl">R$ {selectedLead.value.toLocaleString()}</p>
                                            </div>
                                            <div className="flex flex-col gap-1">
                                                <label className="text-[10px] uppercase font-bold text-gray-400">Status</label>
                                                <select 
                                                    value={selectedLead.status_id}
                                                    onChange={(e) => updateLeadStatus(selectedLead.id, parseInt(e.target.value))}
                                                    className="bg-gray-100 border-none rounded-lg text-sm py-2 px-3 focus:ring-2 focus:ring-blue-500"
                                                >
                                                    {stages.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                                                </select>
                                            </div>
                                        </div>
                                    </div>

                                    <div>
                                        <h3 className="font-bold text-sm uppercase text-gray-400 mb-4">Contato</h3>
                                        <div className="space-y-4">
                                            <div className="flex items-center gap-3">
                                                <div className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-500">
                                                    <Users size={16} />
                                                </div>
                                                <div>
                                                    <p className="text-sm font-medium">{selectedLead.contact_name}</p>
                                                    <p className="text-xs text-gray-500">{selectedLead.contact_phone}</p>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {activeTab === 'contacts' && (
                        <div className="max-w-4xl mx-auto">
                            <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
                                <div className="p-6 border-b border-gray-100 flex justify-between items-center">
                                    <h2 className="text-xl font-bold">Meus Contatos</h2>
                                    <span className="text-sm text-gray-500">{leads.length} contatos encontrados</span>
                                </div>
                                <div className="divide-y divide-gray-100">
                                    {leads.map(lead => (
                                        <div key={lead.id} className="p-4 hover:bg-gray-50 transition-colors flex items-center justify-between">
                                            <div className="flex items-center gap-4">
                                                <div className="w-12 h-12 rounded-full bg-blue-100 flex items-center justify-center text-blue-600 font-bold text-lg">
                                                    {lead.contact_name?.[0]}
                                                </div>
                                                <div>
                                                    <h4 className="font-bold text-gray-900">{lead.contact_name}</h4>
                                                    <p className="text-sm text-gray-500 flex items-center gap-2">
                                                        <Phone size={14} /> {lead.contact_phone}
                                                    </p>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-3">
                                                <button 
                                                    onClick={() => { setSelectedLeadId(lead.id); setActiveTab('chat'); }}
                                                    className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                                                    title="Conversar"
                                                >
                                                    <MessageSquare size={20} />
                                                </button>
                                                <button 
                                                    onClick={() => { setSelectedLeadId(lead.id); setActiveTab('leads'); }}
                                                    className="p-2 text-gray-400 hover:bg-gray-100 rounded-lg transition-colors"
                                                    title="Ver no Funil"
                                                >
                                                    <LayoutDashboard size={20} />
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                    {leads.length === 0 && (
                                        <div className="p-12 text-center text-gray-400">
                                            <Users size={48} className="mx-auto mb-4 opacity-20" />
                                            <p>Nenhum contato encontrado</p>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}

                    {activeTab === 'tasks' && (
                        <div className="max-w-4xl mx-auto flex flex-col gap-6">
                            <div className="flex justify-between items-center">
                                <h2 className="text-2xl font-bold">Minhas Tarefas</h2>
                                <div className="flex gap-2">
                                    <span className="bg-blue-100 text-blue-700 px-3 py-1 rounded-full text-xs font-bold">
                                        {tasks.filter(t => !t.completed).length} Pendentes
                                    </span>
                                    <span className="bg-green-100 text-green-700 px-3 py-1 rounded-full text-xs font-bold">
                                        {tasks.filter(t => t.completed).length} Concluídas
                                    </span>
                                </div>
                            </div>

                            <div className="grid gap-4">
                                {tasks.map(task => (
                                    <div 
                                        key={task.id} 
                                        className={cn(
                                            "bg-white p-4 rounded-2xl shadow-sm border border-gray-200 flex items-center gap-4 transition-all",
                                            task.completed && "opacity-60"
                                        )}
                                    >
                                        <button 
                                            onClick={() => toggleTask(task.id, task.completed)}
                                            className={cn(
                                                "w-6 h-6 rounded-full border-2 flex items-center justify-center transition-colors",
                                                task.completed ? "bg-green-500 border-green-500 text-white" : "border-gray-300 hover:border-blue-500"
                                            )}
                                        >
                                            {task.completed && <Check size={14} />}
                                        </button>
                                        
                                        <div className="flex-1">
                                            <h4 className={cn("font-semibold", task.completed && "line-through")}>{task.title}</h4>
                                            {task.description && <p className="text-sm text-gray-500 mt-1">{task.description}</p>}
                                            <div className="flex items-center gap-4 mt-2">
                                                {task.due_date && (
                                                    <div className="flex items-center gap-1.5 text-xs text-gray-400">
                                                        <Clock size={12} />
                                                        <span>Vence em: {format(new Date(task.due_date), 'dd/MM/yyyy')}</span>
                                                    </div>
                                                )}
                                                {task.lead_name && (
                                                    <div className="flex items-center gap-1.5 text-xs text-blue-500 font-medium">
                                                        <Users size={12} />
                                                        <span>Lead: {task.lead_name}</span>
                                                    </div>
                                                )}
                                            </div>
                                        </div>

                                        <button 
                                            onClick={() => deleteTask(task.id)}
                                            className="p-2 text-gray-400 hover:text-red-500 transition-colors"
                                        >
                                            <Trash2 size={18} />
                                        </button>
                                    </div>
                                ))}
                                {tasks.length === 0 && (
                                    <div className="bg-white rounded-2xl border border-dashed border-gray-300 p-12 text-center text-gray-400">
                                        <CheckSquare size={48} className="mx-auto mb-4 opacity-20" />
                                        <p>Nenhuma tarefa cadastrada</p>
                                        <button 
                                            onClick={() => setIsAddingTask(true)}
                                            className="mt-4 text-blue-600 font-medium hover:underline"
                                        >
                                            Criar minha primeira tarefa
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {activeTab === 'settings' && (
                        <div className="max-w-4xl mx-auto flex flex-col gap-8">
                            <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-8">
                                <div className="flex justify-between items-center mb-8">
                                    <h2 className="text-2xl font-bold">Contas WhatsApp</h2>
                                    <button 
                                        onClick={() => setIsAddingInstance(true)}
                                        className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-2"
                                    >
                                        <Plus size={18} /> Adicionar Conta
                                    </button>
                                </div>
                                
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    {whatsappInstances.map(inst => (
                                        <div key={inst.id} className="bg-gray-50 rounded-xl p-6 border border-gray-100">
                                            <div className="flex justify-between items-start mb-6">
                                                <div className="flex items-center gap-3">
                                                    <div className={cn(
                                                        "w-10 h-10 rounded-full flex items-center justify-center text-white font-bold",
                                                        inst.status === 'open' ? "bg-green-500" : "bg-red-500"
                                                    )}>
                                                        {inst.name[0]}
                                                    </div>
                                                    <div>
                                                        <h4 className="font-bold">{inst.name}</h4>
                                                        <p className="text-xs text-gray-500">{inst.phone || 'Não conectado'}</p>
                                                    </div>
                                                </div>
                                                <button 
                                                    onClick={() => deleteInstance(inst.id)}
                                                    className="text-gray-400 hover:text-red-500 transition-colors"
                                                >
                                                    <Trash2 size={18} />
                                                </button>
                                            </div>

                                            <div className="flex flex-col items-center gap-4">
                                                {inst.status === 'open' ? (
                                                    <div className="flex items-center gap-2 text-green-600 font-medium text-sm">
                                                        <CheckCircle2 size={16} /> Conectado
                                                    </div>
                                                ) : inst.qr ? (
                                                    <div className="text-center">
                                                        <div className="bg-white p-3 rounded-lg shadow-sm inline-block mb-3">
                                                            <QRCodeSVG value={inst.qr} size={160} />
                                                        </div>
                                                        <p className="text-xs text-gray-500">Escaneie para conectar</p>
                                                    </div>
                                                ) : (
                                                    <div className="flex items-center gap-2 text-gray-400 text-sm">
                                                        <Loader2 className="animate-spin" size={16} /> Conectando...
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-8">
                                <h3 className="text-lg font-semibold mb-2 flex items-center gap-2">
                                    <LayoutDashboard size={20} /> Etapas do Funil
                                </h3>
                                <p className="text-sm text-gray-500 mb-6">Arraste para reordenar as etapas do seu processo de vendas.</p>
                                
                                <DndContext 
                                    sensors={sensors}
                                    collisionDetection={closestCenter}
                                    onDragEnd={handleDragEnd}
                                >
                                    <SortableContext 
                                        items={stages.map(s => s.id)}
                                        strategy={verticalListSortingStrategy}
                                    >
                                        <div className="space-y-2">
                                            {stages.map(stage => (
                                                <SortableStageItem 
                                                    key={stage.id}
                                                    stage={stage}
                                                    editingStageId={editingStageId}
                                                    editingStageName={editingStageName}
                                                    editingStageColor={editingStageColor}
                                                    setEditingStageId={setEditingStageId}
                                                    setEditingStageName={setEditingStageName}
                                                    setEditingStageColor={setEditingStageColor}
                                                    updateStage={updateStage}
                                                />
                                            ))}
                                        </div>
                                    </SortableContext>
                                </DndContext>
                            </div>
                        </div>
                    )}
                </div>
            </main>

            {/* Add Task Modal */}
            {isAddingTask && (
                <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                    <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in duration-200">
                        <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
                            <h2 className="text-xl font-bold flex items-center gap-2">
                                <CheckSquare className="text-blue-600" size={24} />
                                Nova Tarefa
                            </h2>
                            <button onClick={() => setIsAddingTask(false)} className="text-gray-400 hover:text-gray-600">
                                <XCircle size={24} />
                            </button>
                        </div>
                        <form onSubmit={handleCreateTask} className="p-6 space-y-4">
                            <div className="space-y-1">
                                <label className="text-xs font-bold text-gray-400 uppercase">Título da Tarefa</label>
                                <input 
                                    required
                                    type="text" 
                                    value={newTaskData.title}
                                    onChange={(e) => setNewTaskData({...newTaskData, title: e.target.value})}
                                    placeholder="Ex: Ligar para cliente" 
                                    className="w-full bg-gray-100 border-none rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-blue-500"
                                />
                            </div>
                            <div className="space-y-1">
                                <label className="text-xs font-bold text-gray-400 uppercase">Descrição (Opcional)</label>
                                <textarea 
                                    value={newTaskData.description}
                                    onChange={(e) => setNewTaskData({...newTaskData, description: e.target.value})}
                                    placeholder="Detalhes sobre a tarefa..." 
                                    className="w-full bg-gray-100 border-none rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-blue-500 h-24 resize-none"
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-1">
                                    <label className="text-xs font-bold text-gray-400 uppercase">Data de Vencimento</label>
                                    <div className="relative">
                                        <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                                        <input 
                                            type="date" 
                                            value={newTaskData.due_date}
                                            onChange={(e) => setNewTaskData({...newTaskData, due_date: e.target.value})}
                                            className="w-full bg-gray-100 border-none rounded-xl pl-10 pr-4 py-3 text-sm focus:ring-2 focus:ring-blue-500"
                                        />
                                    </div>
                                </div>
                                <div className="space-y-1">
                                    <label className="text-xs font-bold text-gray-400 uppercase">Vincular Lead</label>
                                    <select 
                                        value={newTaskData.lead_id}
                                        onChange={(e) => setNewTaskData({...newTaskData, lead_id: e.target.value})}
                                        className="w-full bg-gray-100 border-none rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-blue-500"
                                    >
                                        <option value="">Nenhum</option>
                                        {leads.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                                    </select>
                                </div>
                            </div>
                            <div className="pt-4">
                                <button 
                                    type="submit"
                                    className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-4 rounded-2xl shadow-lg shadow-blue-200 transition-all active:scale-95"
                                >
                                    Criar Tarefa
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
            {isAddingLead && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
                    <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
                        <div className="p-6 border-b border-gray-100 flex justify-between items-center">
                            <h3 className="text-xl font-bold">Novo Lead</h3>
                            <button onClick={() => setIsAddingLead(false)} className="text-gray-400 hover:text-gray-600">
                                <XCircle size={24} />
                            </button>
                        </div>
                        <form className="p-6 space-y-4" onSubmit={async (e) => {
                            e.preventDefault();
                            const formData = new FormData(e.currentTarget);
                            const data = {
                                name: formData.get('name'),
                                value: parseFloat(formData.get('value') as string),
                                status_id: 1,
                                whatsapp_instance_id: parseInt(formData.get('whatsapp_instance_id') as string),
                                contact_name: formData.get('contact_name'),
                                contact_phone: formData.get('contact_phone')
                            };
                            await fetch('/api/leads', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify(data)
                            });
                            setIsAddingLead(false);
                            fetchLeads();
                        }}>
                            <div className="flex flex-col gap-1">
                                <label className="text-xs font-bold text-gray-500 uppercase">Nome do Lead</label>
                                <input name="name" required className="bg-gray-100 border-none rounded-lg p-3 text-sm focus:ring-2 focus:ring-blue-500" placeholder="Ex: Projeto Website" />
                            </div>
                            <div className="flex flex-col gap-1">
                                <label className="text-xs font-bold text-gray-500 uppercase">Valor Estimado</label>
                                <div className="relative">
                                    <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                                    <input name="value" type="number" step="0.01" required className="w-full bg-gray-100 border-none rounded-lg pl-10 pr-4 py-3 text-sm focus:ring-2 focus:ring-blue-500" placeholder="0.00" />
                                </div>
                            </div>
                            <div className="flex flex-col gap-1">
                                <label className="text-xs font-bold text-gray-500 uppercase">Nome do Contato</label>
                                <input name="contact_name" required className="bg-gray-100 border-none rounded-lg p-3 text-sm focus:ring-2 focus:ring-blue-500" placeholder="Ex: João Silva" />
                            </div>
                            <div className="flex flex-col gap-1">
                                <label className="text-xs font-bold text-gray-500 uppercase">Telefone (WhatsApp)</label>
                                <div className="relative">
                                    <Phone className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                                    <input 
                                        name="contact_phone" 
                                        required 
                                        type="tel"
                                        pattern="[0-9]{10,15}"
                                        title="O número deve conter apenas dígitos (10 a 15 caracteres), incluindo o código do país (ex: 5511999999999)"
                                        className="w-full bg-gray-100 border-none rounded-lg pl-10 pr-4 py-3 text-sm focus:ring-2 focus:ring-blue-500" 
                                        placeholder="Ex: 5511999999999" 
                                    />
                                </div>
                                <p className="text-[10px] text-gray-400 mt-1">Apenas números, com código do país e DDD.</p>
                            </div>
                            <div className="flex flex-col gap-1">
                                <label className="text-xs font-bold text-gray-500 uppercase">Conta WhatsApp</label>
                                <select name="whatsapp_instance_id" required className="bg-gray-100 border-none rounded-lg p-3 text-sm focus:ring-2 focus:ring-blue-500">
                                    {connectedInstances.length > 0 ? (
                                        connectedInstances.map(inst => (
                                            <option key={inst.id} value={inst.id}>{inst.name} ({inst.phone})</option>
                                        ))
                                    ) : (
                                        <option value="" disabled>Nenhuma conta conectada</option>
                                    )}
                                </select>
                            </div>
                            <button 
                                type="submit" 
                                disabled={connectedInstances.length === 0}
                                className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-gray-400 text-white font-bold py-3 rounded-xl transition-colors mt-4"
                            >
                                Criar Lead
                            </button>
                        </form>
                    </div>
                </div>
            )}

            {/* Add Instance Modal */}
            {isAddingInstance && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
                    <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
                        <div className="p-6 border-b border-gray-100 flex justify-between items-center">
                            <h3 className="text-xl font-bold">Adicionar Conta WhatsApp</h3>
                            <button onClick={() => setIsAddingInstance(false)} className="text-gray-400 hover:text-gray-600">
                                <XCircle size={24} />
                            </button>
                        </div>
                        <form className="p-6 space-y-4" onSubmit={async (e) => {
                            e.preventDefault();
                            const formData = new FormData(e.currentTarget);
                            const name = formData.get('name') as string;
                            const res = await fetch('/api/whatsapp/instances', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ name })
                            });
                            if (res.ok) {
                                setIsAddingInstance(false);
                                fetchData();
                            }
                        }}>
                            <div className="flex flex-col gap-1">
                                <label className="text-xs font-bold text-gray-500 uppercase">Nome da Conta</label>
                                <input name="name" required className="bg-gray-100 border-none rounded-lg p-3 text-sm focus:ring-2 focus:ring-blue-500" placeholder="Ex: Vendas, Suporte..." />
                            </div>
                            <button type="submit" className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 rounded-xl transition-colors mt-4">
                                Iniciar Conexão
                            </button>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
