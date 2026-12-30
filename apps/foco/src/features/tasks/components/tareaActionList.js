import AttachIcon from '@mui/icons-material/AttachFile';
import CancelIcon from '@mui/icons-material/CancelOutlined';
import CompleteIcon from '@mui/icons-material/CheckCircleOutlined';
import DeleteIcon from '@mui/icons-material/DeleteOutlined';
import EditIcon from '@mui/icons-material/EditOutlined';
import BacklogIcon from '@mui/icons-material/Inventory2Outlined';
import GoogleIcon from '@mui/icons-material/Google';
import DelegateIcon from '@mui/icons-material/PersonAddOutlined';
import PriorityIcon from '@mui/icons-material/PriorityHigh';
import ReactivateIcon from '@mui/icons-material/RefreshOutlined';
import SyncIcon from '@mui/icons-material/Sync';
import { getAnchorDate } from '@shared/utils/agendaRules';

/**
 * Acciones de una tarea según su estado, en orden. La barra del detalle y el menú rápido muestran
 * esta misma lista; una acción sin su función no aparece.
 */
export function getTareaActions({
  tarea,
  onEdit,
  onDelete,
  onDelegate,
  onTogglePriority,
  onAttach,
  onComplete,
  onReactivate,
  onCancel,
  onSendToBacklog,
  onGoogleSync,
  syncingToGoogle = false,
  googleTasksSync,
}) {
  const estado = String(tarea?.estado || '').toUpperCase();
  const cancelled = estado === 'CANCELADA';
  const done = !cancelled && (Boolean(tarea?.completada) || estado === 'COMPLETADA');
  const open = !cancelled && !done;
  // Turno de una serie que solo se dibuja: lo que lo cambia lo crea; no hay fila que borrar
  const drawn = Boolean(tarea?.virtual);
  const high = tarea?.prioridad === 'ALTA';
  const synced = Boolean(googleTasksSync?.enabled || googleTasksSync?.googleTaskId);

  return [
    open && onComplete && { key: 'complete', Icon: CompleteIcon, label: 'Completar', onClick: () => onComplete(tarea) },
    !open && onReactivate && { key: 'reactivate', Icon: ReactivateIcon, label: 'Reactivar', onClick: () => onReactivate(tarea) },
    onEdit && { key: 'edit', Icon: EditIcon, label: 'Editar', onClick: () => onEdit(tarea) },
    open && tarea?.tipo !== 'EVENTO' && getAnchorDate(tarea) && onSendToBacklog && {
      key: 'backlog', Icon: BacklogIcon, label: 'Enviar al backlog', onClick: () => onSendToBacklog(tarea),
    },
    !cancelled && tarea?.tipo !== 'EVENTO' && onTogglePriority && {
      key: 'priority',
      Icon: PriorityIcon,
      label: high ? 'Quitar prioridad alta' : 'Prioridad alta',
      color: high ? 'error.light' : undefined,
      pressed: high,
      onClick: () => onTogglePriority(tarea),
    },
    open && onDelegate && { key: 'delegate', Icon: DelegateIcon, label: 'Delegar', onClick: () => onDelegate(tarea) },
    !cancelled && !drawn && onAttach && { key: 'attach', Icon: AttachIcon, label: 'Adjuntar', onFiles: onAttach },
    !cancelled && onGoogleSync && {
      key: 'googleSync',
      Icon: syncingToGoogle ? SyncIcon : GoogleIcon,
      label: synced ? 'Sincronizar ahora con Google' : 'Sincronizar con Google',
      color: synced ? 'success.main' : undefined,
      disabled: syncingToGoogle,
      onClick: onGoogleSync,
    },
    open && onCancel && { key: 'cancel', Icon: CancelIcon, label: 'Cancelar tarea', onClick: () => onCancel(tarea) },
    !drawn && onDelete && { key: 'delete', Icon: DeleteIcon, label: 'Eliminar', confirm: true, onClick: () => onDelete(tarea._id) },
  ].filter(Boolean);
}
