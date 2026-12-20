import { useState, useEffect, useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import Card from '../components/ui/Card';
import Button from '../components/ui/Button';
import Modal from '../components/ui/Modal';
import Input from '../components/ui/Input';
import Select from '../components/ui/Select';
import api from '../api/axios';
import { Search, UserPlus, Phone, AtSign, ShieldAlert, ShieldCheck, Edit, ExternalLink, StickyNote } from 'lucide-react';
import type { Cliente, Proveedor, EnlaceProveedor } from '../types';
import ProveedorLinksInput from '../components/ui/ProveedorLinksInput';
import { useMetadata } from '../context/MetadataContext';

const formatWhatsAppTarget = (contacto: string) => {
  return contacto
    .trim()
    .replace(/^https?:\/\/(www\.)?wa\.me\//i, '')
    .replace(/^wa\.me\//i, '')
    .split('?')[0]
    .replace(/^@/, '')
    .replace(/[+\s-]/g, '')
    .replace(/\/+$/, '');
};

const stripWhatsAppPrefix = (val: string) =>
  val
    .trim()
    .replace(/^https?:\/\/(www\.)?wa\.me\//i, '')
    .replace(/^wa\.me\//i, '')
    .split('?')[0]
    .replace(/^@/, '')
    .replace(/\/+$/, '');

const isValidPhone = (val: string) => {
  const noSep = stripWhatsAppPrefix(val).replace(/[\s-]/g, '');
  return /^\+?[0-9]{7,15}$/.test(noSep);
};

const isValidUsername = (val: string) => {
  const cleaned = stripWhatsAppPrefix(val);
  return /^[a-zA-Z0-9._]{3,50}$/.test(cleaned) && /[a-zA-Z]/.test(cleaned);
};

const isValidContactOrUsername = (val: string) => isValidPhone(val) || isValidUsername(val);

const baseActorFormSchema = z.object({
  nombre: z.string().min(2, 'El nombre debe tener al menos 2 caracteres'),
  telefono: z.string(),
  username: z.string(),
  tipo: z.enum(['FINAL', 'REVENDEDOR']),
  dias_gracia_max: z.number().int().min(0, 'No puede ser negativo'),
  saldo_a_favor: z.number().min(0, 'No puede ser negativo'),
  observaciones: z.string(),
});

type ActorFormValues = z.infer<typeof baseActorFormSchema>;

export default function ClientesPage() {
  const { refreshMetadata } = useMetadata();
  const [activeTab, setActiveTab] = useState<'clientes' | 'proveedores'>('clientes');
  const [searchQuery, setSearchQuery] = useState('');
  
  // Data lists
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Modals state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'add' | 'edit'>('add');
  const [selectedActorId, setSelectedActorId] = useState<number | null>(null);
  const [formError, setFormError] = useState('');
  const [provLinks, setProvLinks] = useState<EnlaceProveedor[]>([]);

  const actorFormSchema = useMemo(() => baseActorFormSchema.superRefine((data, ctx) => {
    const tel = (data.telefono || '').trim();
    const user = (data.username || '').trim();
    if (activeTab === 'clientes') {
      if (!tel && !user) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Ingresa al menos un teléfono o un username de WhatsApp',
          path: ['telefono'],
        });
      }
      if (tel && !isValidPhone(tel)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Ingresa un teléfono válido de 7 a 15 dígitos (ej: +573001234567)',
          path: ['telefono'],
        });
      }
      if (user && !isValidUsername(user)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Ingresa un username de WhatsApp válido (ej: agaraystreaming)',
          path: ['username'],
        });
      }
    } else {
      if (!tel || !isValidContactOrUsername(tel)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Ingresa un teléfono válido (ej: +573001234567) o un username de WhatsApp',
          path: ['telefono'],
        });
      }
    }
  }), [activeTab]);

  const { register, handleSubmit: handleFormSubmit, reset, formState: { errors } } = useForm<ActorFormValues>({
    resolver: zodResolver(actorFormSchema),
    defaultValues: {
      nombre: '',
      telefono: '',
      username: '',
      tipo: 'FINAL',
      dias_gracia_max: 3,
      saldo_a_favor: 0,
      observaciones: '',
    }
  });

  const fetchClientes = async () => {
    try {
      setLoading(true);
      const res = await api.get('/clientes/');
      setClientes(res.data);
    } catch (err: unknown) {
      setError('Error al cargar clientes');
    } finally {
      setLoading(false);
    }
  };

  const fetchProveedores = async () => {
    try {
      setLoading(true);
      const res = await api.get('/proveedores/');
      setProveedores(res.data);
    } catch (err: unknown) {
      setError('Error al cargar proveedores');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchClientes();
    fetchProveedores();
  }, []);

  const handleOpenAdd = () => {
    setModalMode('add');
    setSelectedActorId(null);
    reset({
      nombre: '',
      telefono: '',
      username: '',
      tipo: 'FINAL',
      dias_gracia_max: 3,
      saldo_a_favor: 0,
      observaciones: '',
    });
    setProvLinks([]);
    setFormError('');
    setIsModalOpen(true);
  };

  const handleOpenEdit = (actor: Cliente | Proveedor) => {
    setModalMode('edit');
    setSelectedActorId(actor.id);
    reset({
      nombre: actor.nombre,
      telefono: actor.telefono || '',
      username: 'username' in actor ? (actor.username || '') : '',
      tipo: 'tipo' in actor ? actor.tipo : 'FINAL',
      dias_gracia_max: 'dias_gracia_max' in actor ? actor.dias_gracia_max : 3,
      saldo_a_favor: 'saldo_a_favor' in actor ? actor.saldo_a_favor : 0,
      observaciones: 'observaciones' in actor ? (actor.observaciones || '') : '',
    });
    setProvLinks('enlaces' in actor && Array.isArray(actor.enlaces) ? actor.enlaces.map(e => ({ nombre: e.nombre, url: e.url })) : []);
    setFormError('');
    setIsModalOpen(true);
  };

  const onSubmit = async (data: ActorFormValues) => {
    setFormError('');
    try {
      if (activeTab === 'clientes') {
        const payload = {
          nombre: data.nombre,
          telefono: data.telefono?.trim() || null,
          username: data.username?.trim() || null,
          tipo: data.tipo,
          estado: 'ACTIVO',
          dias_gracia_max: data.dias_gracia_max,
        };
        if (modalMode === 'add') {
          await api.post('/clientes/', payload);
        } else if (selectedActorId !== null) {
          await api.put(`/clientes/${selectedActorId}`, payload);
        }
        await fetchClientes();
        await refreshMetadata();
      } else {
        const cleanLinks = provLinks
          .filter(l => l.url.trim() !== '')
          .map(l => ({ nombre: l.nombre.trim() || 'Link', url: l.url.trim() }));
        const payload = {
          nombre: data.nombre,
          telefono: data.telefono,
          saldo_a_favor: data.saldo_a_favor,
          observaciones: data.observaciones?.trim() || null,
          enlaces: cleanLinks,
        };
        if (modalMode === 'add') {
          await api.post('/proveedores/', payload);
        } else if (selectedActorId !== null) {
          await api.put(`/proveedores/${selectedActorId}`, payload);
        }
        await fetchProveedores();
        await refreshMetadata();
      }
      setIsModalOpen(false);
    } catch (err: any) {
      setFormError(err.response?.data?.detail || 'Error al guardar datos. Verifica los campos.');
    }
  };

  const handleBanToggle = async (cliente: Cliente) => {
    try {
      if (cliente.estado === 'BANEADO') {
        await api.put(`/clientes/${cliente.id}`, {
          nombre: cliente.nombre,
          telefono: cliente.telefono || null,
          username: cliente.username || null,
          tipo: cliente.tipo,
          estado: 'ACTIVO',
          dias_gracia_max: cliente.dias_gracia_max,
        });
      } else {
        await api.put(`/clientes/${cliente.id}/ban`);
      }
      await fetchClientes();
      await refreshMetadata();
    } catch (err: unknown) {
      alert('Error al cambiar el estado del cliente');
    }
  };

  const filteredClientes = clientes.filter(c => {
    const q = searchQuery.toLowerCase();
    return (
      c.nombre.toLowerCase().includes(q) ||
      (c.telefono || '').toLowerCase().includes(q) ||
      (c.username || '').toLowerCase().includes(q)
    );
  });

  const filteredProveedores = proveedores.filter(p =>
    p.nombre.toLowerCase().includes(searchQuery.toLowerCase()) ||
    p.telefono.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-extrabold text-slate-100 tracking-tight">Actores del Sistema</h1>
          <p className="text-slate-400 text-sm mt-1">Gestiona tus clientes y proveedores en un solo lugar.</p>
        </div>
        <Button 
          variant="primary" 
          leftIcon={<UserPlus className="w-4 h-4" />}
          onClick={handleOpenAdd}
        >
          {activeTab === 'clientes' ? 'Nuevo Cliente' : 'Nuevo Proveedor'}
        </Button>
      </div>

      {/* Tabs Selector */}
      <div className="flex border-b border-slate-800 gap-6" role="tablist" aria-label="Actor Tabs">
        <button
          role="tab"
          aria-selected={activeTab === 'clientes'}
          aria-controls="panel-clientes"
          id="tab-clientes"
          onClick={() => { setActiveTab('clientes'); setSearchQuery(''); }}
          className={`py-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
            activeTab === 'clientes' ? 'border-cyan-400 text-cyan-400' : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          Clientes
        </button>
        <button
          role="tab"
          aria-selected={activeTab === 'proveedores'}
          aria-controls="panel-proveedores"
          id="tab-proveedores"
          onClick={() => { setActiveTab('proveedores'); setSearchQuery(''); }}
          className={`py-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
            activeTab === 'proveedores' ? 'border-cyan-400 text-cyan-400' : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          Proveedores
        </button>
      </div>

      {/* Barra de búsqueda */}
      <div className="max-w-md">
        <Input
          placeholder="Buscar por nombre, teléfono o username..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          leftIcon={<Search className="w-4 h-4 text-slate-500" />}
        />
      </div>

      {/* Listado */}
      {loading ? (
        <p className="text-slate-400 text-sm">Cargando datos...</p>
      ) : error ? (
        <p className="text-red-400 text-sm">{error}</p>
      ) : activeTab === 'clientes' ? (
        <div 
          id="panel-clientes" 
          role="tabpanel" 
          aria-labelledby="tab-clientes"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
        >
          {filteredClientes.map((cliente) => (
            <Card 
              key={cliente.id} 
              className={`flex flex-col justify-between bg-gradient-to-br from-purple-500/40 to-white/10 dark:from-purple-950/20 dark:to-slate-900 border-purple-200/50 dark:border-slate-800 ${cliente.estado === 'BANEADO' ? 'opacity-60 !border-red-900/50 !from-red-950/10 !to-red-950/5' : ''}`}
            >
              <div>
                <div className="flex justify-between items-start gap-2">
                  <h3 className="font-bold text-black dark:text-slate-100 text-lg leading-tight">{cliente.nombre}</h3>
                  <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                    cliente.tipo === 'REVENDEDOR' ? 'bg-cyan-500/20 text-cyan-400' : 'bg-slate-800 text-slate-300'
                  }`}>
                    {cliente.tipo}
                  </span>
                </div>
                <div className="mt-3 space-y-1.5 text-xs text-slate-400">
                  {cliente.telefono && (
                    <p className="flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-slate-500" />
                      <a href={`https://wa.me/${formatWhatsAppTarget(cliente.telefono)}`} target="_blank" rel="noreferrer" className="hover:text-cyan-400 transition-colors">
                        {cliente.telefono}
                      </a>
                    </p>
                  )}
                  {cliente.username && (
                    <p className="flex items-center gap-1.5">
                      <AtSign className="w-3.5 h-3.5 text-slate-500" />
                      <a href={`https://wa.me/${formatWhatsAppTarget(cliente.username)}`} target="_blank" rel="noreferrer" className="hover:text-cyan-400 transition-colors">
                        {cliente.username}
                      </a>
                    </p>
                  )}
                  <p>Días de gracia: <span className="text-slate-200 font-medium">{cliente.dias_gracia_max}</span></p>
                  <p>
                    Estado:{' '}
                    <span className={`font-semibold ${cliente.estado === 'BANEADO' ? 'text-red-500' : 'text-green-700 dark:text-green-400'}`}>
                      {cliente.estado}
                    </span>
                  </p>
                </div>
              </div>
              
              <div className="flex gap-2 mt-5 border-t border-slate-800/80 pt-4">
                <Button 
                  size="sm" 
                  leftIcon={<Edit className="w-3.5 h-3.5" />}
                  className="flex-1 !bg-[#8b5fbf] !text-white hover:!bg-[#7a50a9] border-none transition-all duration-200 shadow-sm"
                  onClick={() => handleOpenEdit(cliente)}
                >
                  Editar
                </Button>
                <Button 
                  size="sm" 
                  leftIcon={cliente.estado === 'BANEADO' ? <ShieldCheck className="w-3.5 h-3.5" /> : <ShieldAlert className="w-3.5 h-3.5" />}
                  className={`flex-1 !text-white border-none transition-all duration-200 shadow-sm ${
                    cliente.estado === 'BANEADO' 
                      ? '!bg-green-700 hover:!bg-green-800' 
                      : '!bg-red-600 hover:!bg-red-700'
                  }`}
                  onClick={() => handleBanToggle(cliente)}
                >
                  {cliente.estado === 'BANEADO' ? 'Activar' : 'Banear'}
                </Button>
              </div>
            </Card>
          ))}
          {filteredClientes.length === 0 && (
            <p className="text-slate-500 text-sm col-span-full">No se encontraron clientes.</p>
          )}
        </div>
      ) : (
        <div 
          id="panel-proveedores" 
          role="tabpanel" 
          aria-labelledby="tab-proveedores"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
        >
          {filteredProveedores.map((proveedor) => (
            <Card key={proveedor.id} className="flex flex-col justify-between bg-rose-50 dark:bg-slate-900 border-rose-100 dark:border-slate-800">
              <div>
                <h3 className="font-bold text-black dark:text-slate-100 text-lg leading-tight">{proveedor.nombre}</h3>
                <div className="mt-3 space-y-1.5 text-xs text-slate-400">
                  <p className="flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-slate-500" />
                    <span>{proveedor.telefono}</span>
                  </p>
                  <p>
                    Saldo a favor:{' '}
                    <span className="text-green-700 dark:text-green-400 font-semibold">
                      ${proveedor.saldo_a_favor.toLocaleString('es-CO')} COP
                    </span>
                  </p>
                  {proveedor.observaciones && proveedor.observaciones.trim() !== '' && (
                    <div className="mt-2 bg-white/60 dark:bg-slate-950/60 border border-rose-200/70 dark:border-slate-800 rounded-lg p-2.5 space-y-1">
                      <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-rose-700 dark:text-amber-400/90">
                        <StickyNote className="w-3 h-3" />
                        <span>Notas</span>
                      </div>
                      <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-words">{proveedor.observaciones}</p>
                    </div>
                  )}
                  {proveedor.enlaces && proveedor.enlaces.length > 0 && (
                    <div className="pt-1.5 flex flex-wrap gap-1.5">
                      {proveedor.enlaces.map((lnk, idx) => (
                        <a
                          key={lnk.id ?? idx}
                          href={lnk.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 hover:bg-cyan-500/20 transition-colors"
                        >
                          <ExternalLink className="w-3 h-3" />
                          {lnk.nombre || 'Link'}
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex gap-2 mt-5 border-t border-slate-800/80 pt-4">
                <Button 
                  size="sm" 
                  leftIcon={<Edit className="w-3.5 h-3.5" />}
                  className="w-full !bg-[#db8a9a] !text-black hover:!bg-[#c97888] border-none transition-all duration-200 shadow-sm"
                  onClick={() => handleOpenEdit(proveedor)}
                >
                  Editar Proveedor
                </Button>
              </div>
            </Card>
          ))}
          {filteredProveedores.length === 0 && (
            <p className="text-slate-500 text-sm col-span-full">No se encontraron proveedores.</p>
          )}
        </div>
      )}

      {/* Modal Agregar/Editar */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={
          activeTab === 'clientes'
            ? modalMode === 'add' ? 'Registrar Nuevo Cliente' : 'Editar Cliente'
            : modalMode === 'add' ? 'Registrar Nuevo Proveedor' : 'Editar Proveedor'
        }
        footer={
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setIsModalOpen(false)}>Cancelar</Button>
            <Button variant="primary" onClick={() => handleFormSubmit(onSubmit)()}>Guardar</Button>
          </div>
        }
      >
        <form onSubmit={handleFormSubmit(onSubmit)} className="space-y-4">
          {formError && (
            <p className="text-xs text-red-400 font-semibold">{formError}</p>
          )}

          <Input
            label="Nombre"
            placeholder="Ej: Juan Pérez"
            error={errors.nombre?.message}
            {...register('nombre')}
          />

          {activeTab === 'clientes' ? (
            <>
              <Input
                label="Teléfono (WhatsApp)"
                placeholder="Ej: +573001234567"
                error={errors.telefono?.message}
                {...register('telefono')}
              />

              <Input
                label="Username de WhatsApp"
                placeholder="Ej: agaraystreaming"
                error={errors.username?.message}
                {...register('username')}
              />
            </>
          ) : (
            <Input
              label="Teléfono o Username de WhatsApp"
              placeholder="Ej: +573001234567 o agaraystreaming"
              error={errors.telefono?.message}
              {...register('telefono')}
            />
          )}

          {activeTab === 'clientes' ? (
            <>
              <Select
                label="Tipo de Cliente"
                error={errors.tipo?.message}
                {...register('tipo')}
                options={[
                  { value: 'FINAL', label: 'Cliente Final' },
                  { value: 'REVENDEDOR', label: 'Revendedor (Mayorista)' },
                ]}
              />

              <Input
                label="Días de gracia máximos"
                type="number"
                error={errors.dias_gracia_max?.message}
                {...register('dias_gracia_max', { valueAsNumber: true })}
                min={0}
              />
            </>
          ) : (
            <>
              <Input
                label="Saldo a Favor (COP)"
                type="number"
                error={errors.saldo_a_favor?.message}
                {...register('saldo_a_favor', { valueAsNumber: true })}
                min={0}
              />
              <div className="flex flex-col gap-1.5 w-full">
                <label htmlFor="actor-prov-observaciones" className="text-xs font-medium text-brand-textMuted">
                  Notas / Observaciones
                </label>
                <textarea
                  id="actor-prov-observaciones"
                  rows={3}
                  placeholder="Ej. Horarios de atención, condiciones de garantía, medio de pago..."
                  className="w-full bg-brand-primary border border-brand-border rounded-xl px-3.5 py-2.5 text-sm text-brand-textPrimary placeholder-brand-textMuted/60 focus:outline-none focus:border-brand-accent focus:ring-2 focus:ring-brand-accent/20 resize-y"
                  {...register('observaciones')}
                />
              </div>
              <ProveedorLinksInput links={provLinks} onChange={setProvLinks} />
            </>
          )}
        </form>
      </Modal>
    </div>
  );
}
