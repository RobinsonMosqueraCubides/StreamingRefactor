import { useState, useEffect } from 'react';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import { addDaysToDateString, getLocalDateString } from '../../utils/dateUtils';
import { AlertCircle, MessageCircle } from 'lucide-react';
import { useMetadata } from '../../context/MetadataContext';

const DEFAULT_RENOVACION_PROVEEDOR_MSG =
  'Hola {proveedor}, te aviso que voy a renovar la cuenta de {plataforma} ({usuario}) con fecha de pago {fecha_pago}. Nueva fecha de vencimiento: {fecha_corte}.';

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

interface RenovacionCuentaModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedCuenta: any;
  proveedorNombre?: string;
  proveedorTelefono?: string | null;
  plataformaNombre?: string;
  credencialEmail?: string;
  onSubmit: (nuevaFechaVencimiento: string) => Promise<void>;
}

export default function RenovacionCuentaModal({
  isOpen,
  onClose,
  selectedCuenta,
  proveedorNombre,
  proveedorTelefono,
  plataformaNombre,
  credencialEmail,
  onSubmit,
}: RenovacionCuentaModalProps) {
  const { plantillas } = useMetadata();
  const [newFechaVencimiento, setNewFechaVencimiento] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);
  const [renewed, setRenewed] = useState(false);

  useEffect(() => {
    setRenewed(false);
    setError('');
    setSuccess('');
    if (selectedCuenta?.fecha_vencimiento) {
      const suggestedStr = addDaysToDateString(selectedCuenta.fecha_vencimiento, 30);
      setNewFechaVencimiento(suggestedStr);
    } else {
      setNewFechaVencimiento('');
    }
  }, [selectedCuenta, isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFechaVencimiento) return;
    setError('');
    setSuccess('');
    setLoading(true);

    try {
      await onSubmit(newFechaVencimiento);
      setSuccess('¡Cuenta Madre renovada con éxito!');
      setRenewed(true);
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Error al renovar la Cuenta Madre.');
    } finally {
      setLoading(false);
    }
  };

  if (!selectedCuenta) return null;

  const fechaPago = getLocalDateString();
  const plantillaRenovacion = plantillas.find((p: any) => p.nombre === 'renovacion_proveedor');
  const templateText = plantillaRenovacion?.mensaje || DEFAULT_RENOVACION_PROVEEDOR_MSG;
  const message = templateText
    .replace(/\{proveedor\}/g, proveedorNombre || 'Proveedor')
    .replace(/\[Plataforma\]|\{plataforma\}/g, plataformaNombre || 'la plataforma')
    .replace(/\[Email\]|\{usuario\}|\{correo\}|\{email\}/g, credencialEmail || 'N/A')
    .replace(/\[Fecha Inicio\]|\{fecha_pago\}|\{fecha_inicio\}/g, fechaPago)
    .replace(/\[Fecha Corte\]|\{fecha_corte\}|\{nueva_fecha\}/g, newFechaVencimiento);
  const waTarget = proveedorTelefono ? formatWhatsAppTarget(proveedorTelefono) : '';
  const waUrl = waTarget ? `https://wa.me/${waTarget}?text=${encodeURIComponent(message)}` : null;

  const handleOpenWhatsApp = () => {
    if (!waUrl) return;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Renovar Cuenta Madre (Proveedor)">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 p-3.5 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-400 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-emerald-400 text-xs font-semibold">
            {success}
          </div>
        )}

        <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-3 space-y-1 text-xs">
          <p className="text-slate-400">
            Plataforma: <strong className="text-slate-200">{plataformaNombre || 'N/A'}</strong>
          </p>
          <p className="text-slate-400 truncate">
            Correo: <strong className="text-slate-200 font-mono">{credencialEmail || 'N/A'}</strong>
          </p>
          <p className="text-slate-400">
            Proveedor: <strong className="text-slate-200">{proveedorNombre || 'Proveedor'}</strong>
          </p>
        </div>

        <Input
          label="Nueva Fecha de Vencimiento"
          type="date"
          value={newFechaVencimiento}
          onChange={(e) => setNewFechaVencimiento(e.target.value)}
          disabled={renewed}
          required
        />

        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-850">
          {!renewed ? (
            <>
              <Button type="button" variant="ghost" onClick={onClose} disabled={loading}>
                Cancelar
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={handleOpenWhatsApp}
                disabled={!waUrl}
                title={!waUrl ? 'Este proveedor no tiene teléfono o username registrado' : undefined}
                leftIcon={<MessageCircle className="w-4 h-4" />}
                className="bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
              >
                Avisar por WhatsApp
              </Button>
              <Button type="submit" disabled={loading} className="bg-cyan-500 hover:bg-cyan-400 text-slate-955 font-bold">
                {loading ? 'Procesando...' : 'Renovar Cuenta'}
              </Button>
            </>
          ) : (
            <>
              <Button type="button" variant="ghost" onClick={onClose}>
                Cerrar
              </Button>
              <Button
                type="button"
                onClick={handleOpenWhatsApp}
                disabled={!waUrl}
                title={!waUrl ? 'Este proveedor no tiene teléfono o username registrado' : undefined}
                leftIcon={<MessageCircle className="w-4 h-4" />}
                className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold"
              >
                Avisar por WhatsApp
              </Button>
            </>
          )}
        </div>
      </form>
    </Modal>
  );
}
