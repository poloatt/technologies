import { useCallback } from 'react';
import { useSnackbar } from 'notistack';
import { isTaskCompleted } from '@shared/utils/agendaRules';
import { syncTareaStatusToGoogleInBackground } from '../form/tareaGoogleSync';

/** Completa o reabre una tarea (con sus subtareas), con deshacer y sync a Google. Devuelve si se guardó. */
export function useToggleTareaCompletion({ updateWithHistory, onUpdateEstado, onRefreshData }) {
  const { enqueueSnackbar } = useSnackbar();

  return useCallback(async (tarea, completar = !isTaskCompleted(tarea)) => {
    if (tarea?.virtual) {
      enqueueSnackbar('No se puede completar esta ocurrencia sin ancla en la serie', { variant: 'warning' });
      return false;
    }
    try {
      const updateData = { estado: completar ? 'COMPLETADA' : 'PENDIENTE', completada: completar };
      if (tarea.subtareas?.length > 0) {
        updateData.subtareas = tarea.subtareas.map((st) => ({ ...st, completada: completar }));
      }
      const updated = await updateWithHistory(tarea._id, updateData, { ...tarea });
      onUpdateEstado?.(updated);
      syncTareaStatusToGoogleInBackground(updated, tarea);
      await onRefreshData?.();
      enqueueSnackbar(completar ? 'Tarea completada' : 'Tarea reactivada', { variant: 'success' });
      return true;
    } catch (error) {
      console.error('Error al cambiar el estado de la tarea:', error);
      enqueueSnackbar(completar ? 'Error al completar tarea' : 'Error al reactivar tarea', { variant: 'error' });
      return false;
    }
  }, [updateWithHistory, onUpdateEstado, onRefreshData, enqueueSnackbar]);
}
