import { useCallback } from 'react';
import { useSnackbar } from 'notistack';
import { syncTareaStatusToGoogleInBackground } from '../form/tareaGoogleSync';

/** Cambia una tarea de día o la envía al backlog. Se ve al instante y vuelve atrás si no se pudo guardar. */
export function useMoveTarea({ updateWithHistory, onUpdateEstado }) {
  const { enqueueSnackbar } = useSnackbar();

  return useCallback(async (tarea, changes, message) => {
    onUpdateEstado?.({ ...tarea, ...changes });
    try {
      const updated = await updateWithHistory(tarea._id, changes, { ...tarea });
      onUpdateEstado?.(updated);
      syncTareaStatusToGoogleInBackground(updated, tarea);
      enqueueSnackbar(message, { variant: 'success' });
    } catch (error) {
      onUpdateEstado?.(tarea);
      console.error('Error al mover la tarea:', error);
      enqueueSnackbar(error.response?.data?.error || 'No se pudo mover la tarea', { variant: 'error' });
    }
  }, [updateWithHistory, onUpdateEstado, enqueueSnackbar]);
}
