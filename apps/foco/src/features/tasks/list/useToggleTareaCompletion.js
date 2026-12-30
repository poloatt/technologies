import { useCallback } from 'react';
import { useSnackbar } from 'notistack';
import { isTaskCompleted } from '@shared/utils/agendaRules';
import { syncTareaStatusToGoogleInBackground } from '../form/tareaGoogleSync';
import { isServerUnreachable, toggleTask } from './taskToggle';

/** Último aviso de este tipo: el siguiente lo reemplaza, para no apilar mensajes contradictorios. */
let lastNotice = null;

/**
 * Completa o reabre una tarea (con sus subtareas), con deshacer y sync a Google. Se ve al instante
 * y vuelve atrás si no se pudo guardar. Devuelve si se guardó.
 */
export function useToggleTareaCompletion({ updateWithHistory, onUpdateEstado, onRefreshData }) {
  const { enqueueSnackbar, closeSnackbar } = useSnackbar();

  return useCallback(async (tarea, completar = !isTaskCompleted(tarea)) => {
    const notify = (message, variant) => {
      if (lastNotice) closeSnackbar(lastNotice);
      lastNotice = enqueueSnackbar(message, { variant, preventDuplicate: false });
    };

    if (tarea?.virtual) {
      notify('No se puede completar esta ocurrencia sin ancla en la serie', 'warning');
      return false;
    }
    try {
      const saved = await toggleTask(tarea, completar, {
        save: (changes) => updateWithHistory(tarea._id, changes, { ...tarea }),
        apply: onUpdateEstado,
        refresh: onRefreshData,
      });
      if (!saved) return false;
      syncTareaStatusToGoogleInBackground(saved, tarea);
      notify(completar ? 'Tarea completada' : 'Tarea reactivada', 'success');
      return true;
    } catch (error) {
      console.error('Error al cambiar el estado de la tarea:', error);
      const accion = completar ? 'completar' : 'reactivar';
      const motivo = isServerUnreachable(error)
        ? 'sin conexión con el servidor'
        : error.response?.data?.error || error.response?.data?.message;
      notify(`No se pudo ${accion} la tarea${motivo ? `: ${motivo}` : ''}`, 'error');
      return false;
    }
  }, [updateWithHistory, onUpdateEstado, onRefreshData, enqueueSnackbar, closeSnackbar]);
}
