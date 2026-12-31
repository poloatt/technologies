import { saveWithRetry } from './taskToggle';
import { useState, useEffect, useCallback, useMemo } from 'react';
import { useSnackbar } from 'notistack';
import { useValuesVisibility } from '@shared/context';
import { useHabits } from '../../habits/context/HabitsContext.jsx';
import { useRutinas } from '../../rutinas/context/RutinasContext.jsx';
import { useResponsive, useScopedPageHistory } from '@shared/hooks';
import { useObjetivosLight } from '../hooks/useObjetivosLight';
import { useTasksForDay } from '../hooks/useTasksForCalendar';
import { useTasksForList } from '../hooks/useTasksForList';
import { formatDateForAPI, parseAPIDate } from '@shared/utils/dateUtils';
import {
  getBacklogTasks, getTasksForToday, getUpcomingGroups, isGoogleCalendarEvent, isTaskOverdue,
} from '@shared/utils/agendaRules';
import {
  collapseRecurring, getPlannedTurnsOn, isPlannedTurn, keepNextPlannedTurn,
} from '@shared/utils/recurringTurns';
import { normalizeTaskList } from '@shared/utils/taskListUtils';
import { buildTareaPayload, syncTareaToGoogleInBackground } from '../form';

/** Por nombre de objetivo; las que no tienen, al final. Dentro de cada uno se conserva el orden. */
const byObjetivo = (a, b) => {
  const [nombreA, nombreB] = [a.objetivo?.nombre, b.objetivo?.nombre];
  if (!nombreA || !nombreB) return Number(!nombreA) - Number(!nombreB);
  return nombreA.localeCompare(nombreB, 'es', { sensitivity: 'base', numeric: true });
};

/**
 * Estado, handlers y toolbar compartidos de la página Tareas.
 * Bootstrap de hábitos/rutina: HabitCarouselRow → useEnsureTodayRutina.
 */
export function useTareasPageController() {
  const { tasks: tareas, setTasks: setTareas, loading, isFetching, refetch: refetchTareas } = useTasksForList();
  const {
    today, viewDate, markItemComplete, patchRutinaSection, updateItemConfiguration,
  } = useRutinas();
  const viewDay = formatDateForAPI(viewDate);
  const otherDay = viewDay === today ? null : viewDay;
  const {
    tareasDelDia, setTasks: setDayTasks, isFetching: isFetchingDay, refetch: refetchDay,
  } = useTasksForDay(viewDate);
  const { objetivos, refetch: refetchObjetivos } = useObjetivosLight();
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingTarea, setEditingTarea] = useState(null);
  const [isGoogleTasksConfigOpen, setIsGoogleTasksConfigOpen] = useState(false);
  const [selectedTareas, setSelectedTareas] = useState([]);
  const { enqueueSnackbar } = useSnackbar();
  const { isMobile } = useResponsive();
  const { showValues } = useValuesVisibility();

  /** Lo del día que se mira: eventos y tareas por estado. */
  const tareasPorEstado = useMemo(() => {
    if (otherDay) {
      const previstos = getPlannedTurnsOn(
        tareas, viewDate, [...tareasDelDia.pendientes, ...tareasDelDia.completadas, ...tareasDelDia.canceladas],
      );
      return {
        eventos: tareasDelDia.eventos,
        retrasadas: tareasDelDia.pendientes.filter((t) => isTaskOverdue(t)),
        pendientes: [...tareasDelDia.pendientes.filter((t) => !isTaskOverdue(t)), ...previstos],
        completadas: tareasDelDia.completadas,
        canceladas: tareasDelDia.canceladas,
      };
    }
    const { eventos, retrasadas, pendientes } = getTasksForToday(tareas);
    const visibles = new Set(normalizeTaskList([...eventos, ...retrasadas, ...pendientes]));
    return {
      eventos: eventos.filter((t) => visibles.has(t)),
      retrasadas: retrasadas.filter((t) => visibles.has(t)),
      pendientes: pendientes.filter((t) => visibles.has(t)),
      completadas: tareasDelDia.completadas,
      canceladas: tareasDelDia.canceladas,
    };
  }, [otherDay, viewDate, tareas, tareasDelDia]);

  /**
   * Lo que viene después del día que se mira. Desde un día pasado, «después» mezclaría lo ya
   * hecho y lo vencido hasta hoy: ahí se cuenta siempre desde hoy.
   */
  const isPastDay = viewDay < today;
  const luegoDay = isPastDay ? today : viewDay;
  const tareasLuego = useMemo(() => {
    const day = parseAPIDate(luegoDay);
    const proximas = getUpcomingGroups(keepNextPlannedTurn(tareas, day), day).flatMap((grupo) => grupo.tareas);
    return collapseRecurring(getUpcomingGroups(normalizeTaskList(proximas), day));
  }, [tareas, luegoDay]);

  const tareasBacklog = useMemo(
    () => normalizeTaskList(getBacklogTasks(tareas)).sort(byObjetivo),
    [tareas],
  );

  const fetchDataStable = useCallback(async () => {
    try {
      await Promise.all([refetchObjetivos(), refetchTareas(), refetchDay()]);
    } catch (error) {
      console.error('Error al recargar datos:', error);
      enqueueSnackbar('Error al recargar datos', { variant: 'error' });
    }
  }, [refetchObjetivos, refetchTareas, refetchDay, enqueueSnackbar]);

  const { fetchHabits } = useHabits();

  const undoDeps = useMemo(() => ({
    markItemComplete,
    patchRutinaSection,
    updateItemConfiguration,
  }), [markItemComplete, patchRutinaSection, updateItemConfiguration]);

  const refetchAfterUndo = useCallback(async () => {
    await Promise.all([fetchDataStable(), fetchHabits().catch(() => {})]);
  }, [fetchDataStable, fetchHabits]);

  const {
    createWithHistory,
    updateWithHistory,
    deleteWithHistory,
  } = useScopedPageHistory(refetchAfterUndo, (error) => {
    console.error('Error al revertir acción:', error);
    enqueueSnackbar('Error al revertir la acción', { variant: 'error' });
  }, { deps: undoDeps });

  const openNewTareaForm = useCallback(() => {
    setEditingTarea(null);
    setIsFormOpen(true);
  }, []);

  const handleDeactivateMultiSelect = useCallback(() => {
    setSelectedTareas([]);
    window.dispatchEvent(new CustomEvent('selectionChanged', {
      detail: { hasSelections: false },
    }));
  }, []);

  const handleSelectTarea = useCallback((tareaId) => {
    setSelectedTareas((prev) => {
      const newSelection = prev.includes(tareaId)
        ? prev.filter((id) => id !== tareaId)
        : [...prev, tareaId];

      window.dispatchEvent(new CustomEvent('selectionChanged', {
        detail: { hasSelections: newSelection.length > 0 },
      }));

      return newSelection;
    });
  }, []);

  const handleSelectAll = useCallback(() => {
    // Los eventos de Google son de solo lectura y los turnos previstos no existen: no entran en la selección
    const seleccionables = tareas.filter((tarea) => !isGoogleCalendarEvent(tarea) && !isPlannedTurn(tarea));
    setSelectedTareas((prev) => {
      if (prev.length === seleccionables.length) {
        window.dispatchEvent(new CustomEvent('selectionChanged', {
          detail: { hasSelections: false },
        }));
        return [];
      }
      window.dispatchEvent(new CustomEvent('selectionChanged', {
        detail: { hasSelections: true },
      }));
      return seleccionables.map((tarea) => tarea._id);
    });
  }, [tareas]);

  const handleDeleteSelected = useCallback(async () => {
    if (selectedTareas.length === 0) return;

    try {
      const results = await Promise.allSettled(
        selectedTareas.map((id) => deleteWithHistory(id)),
      );

      const successful = results.filter(
        (result) => result.status === 'fulfilled' && result.value?.success !== false,
      ).length;
      const failed = results.length - successful;

      if (successful > 0) {
        enqueueSnackbar(`${successful} tarea(s) eliminada(s) exitosamente`, { variant: 'success' });
      }
      if (failed > 0) {
        enqueueSnackbar(`${failed} tarea(s) ya fueron eliminadas`, { variant: 'warning' });
      }

      setSelectedTareas([]);
      window.dispatchEvent(new CustomEvent('selectionChanged', {
        detail: { hasSelections: false },
      }));

      await fetchDataStable();
    } catch (error) {
      console.error('Error al eliminar tareas:', error);
      enqueueSnackbar('Error al eliminar las tareas', { variant: 'error' });
    }
  }, [selectedTareas, deleteWithHistory, enqueueSnackbar, fetchDataStable]);


  const handleDelete = useCallback(async (id) => {
    try {
      const result = await deleteWithHistory(id);

      setDayTasks((prev) => prev.filter((tarea) => tarea._id !== id));
      if (result?.message === 'Ya eliminada') {
        enqueueSnackbar('La tarea ya fue eliminada', { variant: 'warning' });
        setTareas((prevTareas) => prevTareas.filter((tarea) => tarea._id !== id));
      } else {
        enqueueSnackbar('Tarea eliminada exitosamente', { variant: 'success' });
        setTareas((prevTareas) => prevTareas.filter((tarea) => tarea._id !== id));
      }
    } catch (error) {
      console.error('Error al eliminar tarea:', error);
      enqueueSnackbar('Error al eliminar la tarea', { variant: 'error' });
    }
  }, [deleteWithHistory, enqueueSnackbar, setTareas, setDayTasks]);

  const handleUpdateEstado = useCallback((tareaActualizada) => {
    // Un turno que solo se dibujaba vuelve como tarea, con otro id: ocupa el lugar de esa fila
    const { virtualId, ...actualizada } = tareaActualizada;
    const esLaMisma = (tarea) => tarea._id === actualizada._id || (virtualId && tarea._id === virtualId);
    // Una completada que se reabre no estaba en la lista: se suma para que no desaparezca
    setTareas((prevTareas) => (
      prevTareas.some(esLaMisma)
        ? prevTareas.map((tarea) => (esLaMisma(tarea) ? actualizada : tarea))
        : [...prevTareas, actualizada]
    ));
    // Puede entrar en el día recién ahora (p. ej. una retrasada que se completa hoy)
    setDayTasks((prev) => [...prev.filter((tarea) => !esLaMisma(tarea)), actualizada]);
    setEditingTarea((prev) =>
      prev && prev._id === tareaActualizada._id ? tareaActualizada : prev,
    );
  }, [setTareas, setDayTasks]);

  const handleFormSubmit = useCallback(async (formData, tareaOverride = null) => {
    const editing = tareaOverride || editingTarea;
    try {
      const datosAEnviar = buildTareaPayload(formData, { editingTarea: editing, objetivos });
      let saved;

      if (editing) {
        if (tareaOverride) {
          // La lista muestra el cambio ya; si no se guarda, vuelve atrás
          handleUpdateEstado({
            ...editing,
            ...datosAEnviar,
            ...(datosAEnviar.repetir !== undefined ? { recurrencia: datosAEnviar.repetir } : null),
            owners: editing.owners,
            objetivo: objetivos.find((o) => String(o._id) === String(datosAEnviar.objetivo)) || editing.objetivo,
          });
        }
        saved = await saveWithRetry(() => updateWithHistory(editing._id, datosAEnviar, editing));
        enqueueSnackbar('Tarea actualizada exitosamente', { variant: 'success' });
        if (tareaOverride) {
          handleUpdateEstado(saved);
        }
      } else {
        saved = await createWithHistory(datosAEnviar);
        enqueueSnackbar('Tarea creada exitosamente', { variant: 'success' });
      }

      syncTareaToGoogleInBackground(saved || datosAEnviar, {
        onSynced: () => enqueueSnackbar('Sincronizada con Google Tasks', { variant: 'info' }),
        onError: (syncErr) => {
          console.warn('Sync Google Tasks tras guardar:', syncErr);
          enqueueSnackbar(
            syncErr.response?.data?.error || 'Tarea guardada; no se pudo sincronizar con Google',
            { variant: 'warning' },
          );
        },
      });

      if (!tareaOverride) {
        setIsFormOpen(false);
        setEditingTarea(null);
      }
      fetchDataStable();
      return true;
    } catch (error) {
      if (tareaOverride) handleUpdateEstado(tareaOverride);
      console.error('Error al guardar tarea:', error.response?.data || error.message);
      enqueueSnackbar(
        error.response?.data?.error || 'Error al guardar la tarea',
        { variant: 'error' },
      );
      return false;
    }
  }, [
    editingTarea,
    objetivos,
    updateWithHistory,
    createWithHistory,
    enqueueSnackbar,
    fetchDataStable,
    handleUpdateEstado,
  ]);

  useEffect(() => {
    const handleHeaderAddButton = (event) => {
      if (event.detail.type === 'tarea') {
        openNewTareaForm();
      }
    };

    const handleAddTask = () => {
      openNewTareaForm();
    };

    const handleUndoTareaAction = async () => {
      try {
        await fetchDataStable();
      } catch (error) {
        console.error('Error al recargar datos después del undo:', error);
      }
    };

    const handleUndoAction = async (event) => {
      if (event.detail?.entity === 'tarea') {
        try {
          await fetchDataStable();
        } catch (error) {
          console.error('Error al recargar datos después del undo (fallback):', error);
        }
      }
    };

    const handleOpenGoogleTasksConfig = () => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      setIsGoogleTasksConfigOpen(true);
    };

    const handleGoogleTasksSyncCompleted = async (event) => {
      await fetchDataStable();
      const { results } = event.detail || {};
      const fromGoogle = results?.tareas?.fromGoogle || results?.fromGoogle;
      if (fromGoogle?.created > 0 || fromGoogle?.updated > 0) {
        enqueueSnackbar(
          `Se han sincronizado ${(fromGoogle.created || 0) + (fromGoogle.updated || 0)} tareas desde Google Tasks`,
          { variant: 'info' },
        );
      }
    };

    window.addEventListener('headerAddButtonClicked', handleHeaderAddButton);
    window.addEventListener('addTask', handleAddTask);
    window.addEventListener('tareasChanged', fetchDataStable);
    window.addEventListener('undoAction', handleUndoAction);
    window.addEventListener('undoAction_tarea', handleUndoTareaAction);
    window.addEventListener('openGoogleTasksConfig', handleOpenGoogleTasksConfig);
    window.addEventListener('googleTasksSyncCompleted', handleGoogleTasksSyncCompleted);
    window.addEventListener('googleCalendarSyncCompleted', fetchDataStable);
    window.addEventListener('deleteSelectedTasks', handleDeleteSelected);
    window.addEventListener('selectAllTasks', handleSelectAll);

    return () => {
      window.removeEventListener('headerAddButtonClicked', handleHeaderAddButton);
      window.removeEventListener('addTask', handleAddTask);
      window.removeEventListener('tareasChanged', fetchDataStable);
      window.removeEventListener('undoAction', handleUndoAction);
      window.removeEventListener('undoAction_tarea', handleUndoTareaAction);
      window.removeEventListener('openGoogleTasksConfig', handleOpenGoogleTasksConfig);
      window.removeEventListener('googleTasksSyncCompleted', handleGoogleTasksSyncCompleted);
      window.removeEventListener('googleCalendarSyncCompleted', fetchDataStable);
      window.removeEventListener('deleteSelectedTasks', handleDeleteSelected);
      window.removeEventListener('selectAllTasks', handleSelectAll);
    };
  }, [fetchDataStable, handleDeleteSelected, handleSelectAll, openNewTareaForm, enqueueSnackbar]);

  const tareasTableCommonProps = {
    showHabitCarousel: true,
    onSubmit: handleFormSubmit,
    onObjetivosUpdate: refetchObjetivos,
    onDelete: handleDelete,
    onUpdateEstado: handleUpdateEstado,
    isArchive: false,
    showValues,
    updateWithHistory,
    isMultiSelectMode: selectedTareas.length > 0,
    selectedTareas,
    onSelectTarea: handleSelectTarea,
    onRefreshData: fetchDataStable,
    objetivos,
  };

  return {
    tareas,
    loading,
    isFetching,
    objetivos,
    refetchObjetivos,
    isMobile,
    otherDay,
    isPastDay,
    isFetchingDay,
    tareasPorEstado,
    tareasLuego,
    tareasBacklog,
    luegoDay,
    luegoFromToday: luegoDay === today,
    tareasTableCommonProps,
    isFormOpen,
    setIsFormOpen,
    editingTarea,
    isGoogleTasksConfigOpen,
    setIsGoogleTasksConfigOpen,
    selectedTareas,
    handleDeactivateMultiSelect,
    handleFormSubmit,
    createWithHistory,
    updateWithHistory,
    deleteWithHistory,
  };
}
