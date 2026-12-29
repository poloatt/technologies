import { useState, useEffect, useCallback, useMemo } from 'react';
import { useSnackbar } from 'notistack';
import { useResponsive, useScopedPageHistory } from '@shared/hooks';
import { useRutinas, useHabits } from '@shared/context';
import { formatDateForAPI } from '@shared/utils/dateUtils';
import useEnsureTodayRutina from './useEnsureTodayRutina';
import { listenOpenHabitsManager } from '../../habits/manager';

/**
 * Estado, eventos toolbar y helpers compartidos para la página Rutinas.
 * Bootstrap de datos: useEnsureTodayRutina. Cada día se resuelve con useRutinaDay.
 */
export function useRutinasPageController() {
  const { enqueueSnackbar } = useSnackbar();
  const { isMobileOrTablet } = useResponsive();
  const {
    rutina,
    viewDate,
    fetchRutinas,
    markItemComplete,
    patchRutinaSection,
    updateItemConfiguration,
  } = useRutinas();
  const { fetchHabits } = useHabits();

  useEnsureTodayRutina();

  const fetchRutinasStable = useCallback(async () => {
    await Promise.all([
      fetchRutinas(true).catch(() => {}),
      fetchHabits().catch(() => {}),
    ]);
  }, [fetchRutinas, fetchHabits]);

  const undoDeps = useMemo(() => ({
    markItemComplete,
    patchRutinaSection,
    updateItemConfiguration,
  }), [markItemComplete, patchRutinaSection, updateItemConfiguration]);

  useScopedPageHistory(
    fetchRutinasStable,
    (err) => {
      console.error('Error al revertir acción en rutinas:', err);
      enqueueSnackbar('Error al revertir la acción', { variant: 'error' });
    },
    { scope: 'rutinas', deps: undoDeps },
  );

  const [editMode, setEditMode] = useState(false);
  const [rutinaToEdit, setRutinaToEdit] = useState(null);
  const [habitsManagerOpen, setHabitsManagerOpen] = useState(false);
  const [habitFormOpen, setHabitFormOpen] = useState(false);

  const handleCloseForm = useCallback(() => {
    setEditMode(false);
    setRutinaToEdit(null);
  }, []);

  const handleEditRutina = useCallback(() => {
    if (!rutina) return;
    setRutinaToEdit(rutina);
    setEditMode(true);
  }, [rutina]);

  useEffect(() => {
    const onOpenAddHabit = () => setHabitFormOpen(true);
    const onOpenHabitsManager = () => setHabitsManagerOpen(true);
    const onEditRutina = () => handleEditRutina();

    window.addEventListener('openAddHabit', onOpenAddHabit);
    const removeHabitsManagerListener = listenOpenHabitsManager(onOpenHabitsManager);
    window.addEventListener('editRutina', onEditRutina);

    return () => {
      window.removeEventListener('openAddHabit', onOpenAddHabit);
      removeHabitsManagerListener();
      window.removeEventListener('editRutina', onEditRutina);
    };
  }, [handleEditRutina]);

  return {
    day: formatDateForAPI(viewDate),
    editMode,
    rutinaToEdit,
    habitsManagerOpen,
    setHabitsManagerOpen,
    habitFormOpen,
    setHabitFormOpen,
    handleCloseForm,
    isMobileOrTablet,
  };
}
