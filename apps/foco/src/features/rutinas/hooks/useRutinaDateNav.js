import { useCallback, useMemo, useState } from 'react';
import { addDays, subDays } from 'date-fns';
import { useRutinas } from '@shared/context';
import { formatDateForAPI, getNormalizedToday } from '@shared/utils/dateUtils';
import { RUTINA_FUTURE_PREVIEW_COPY, RUTINA_HISTORICAL_COPY } from '@shared/copy/agendaTerminology';
import { getRutinaCompletionStats } from '@shared/habits';
import useRutinaDay from './useRutinaDay';

/**
 * Navegación diaria del date hero de rutinas (fecha, Hoy, ‹ ›, picker).
 */
export function useRutinaDateNav() {
  const { viewDate, today, setViewDate } = useRutinas();
  const day = formatDateForAPI(viewDate);
  const {
    rutina: effectiveRutina, dayMode, loading, habits, habitPrefs, customSections, rutinas,
  } = useRutinaDay(day);

  const [datePickerAnchor, setDatePickerAnchor] = useState(null);
  const datePickerOpen = Boolean(datePickerAnchor);

  const onPrevious = useCallback(() => setViewDate(subDays(viewDate, 1)), [setViewDate, viewDate]);
  const onNext = useCallback(() => setViewDate(addDays(viewDate, 1)), [setViewDate, viewDate]);
  const goToToday = useCallback(() => setViewDate(getNormalizedToday()), [setViewDate]);

  const handleDateClick = useCallback((event) => {
    setDatePickerAnchor(event.currentTarget);
  }, []);

  const handleDatePickerClose = useCallback(() => {
    setDatePickerAnchor(null);
  }, []);

  const handleDateChange = useCallback((newDate) => {
    if (!newDate) return;
    setViewDate(newDate);
    handleDatePickerClose();
  }, [handleDatePickerClose, setViewDate]);

  const completionStats = useMemo(
    () => getRutinaCompletionStats(effectiveRutina, habits, habitPrefs, {
      customSections,
      allRutinas: rutinas,
    }),
    [effectiveRutina, habits, habitPrefs, customSections, rutinas],
  );

  const completionPercentage = completionStats.percentage;
  const totalCompleted = completionStats.completed;
  const totalVisible = completionStats.total;
  const deferredCount = completionStats.deferredCount || 0;

  const deferredSuffix = deferredCount > 0
    ? ` (${deferredCount} ${deferredCount === 1 ? 'pospuesto/ignorado excluido' : 'pospuestos/ignorados excluidos'})`
    : '';

  const completionTooltip = dayMode === 'future'
    ? RUTINA_FUTURE_PREVIEW_COPY.completionTooltip
    : (totalVisible > 0
      ? `${dayMode === 'historical'
        ? RUTINA_HISTORICAL_COPY.completionTooltip(totalCompleted, totalVisible)
        : `${totalCompleted}/${totalVisible} completados`}${deferredSuffix}`
      : (deferredCount > 0
        ? 'Todos los hábitos de hoy fueron pospuestos o ignorados'
        : 'Sin ítems activos'));

  const navHandlers = useMemo(() => ({
    onPrevious,
    onNext,
    prevTooltip: 'Día anterior',
    nextTooltip: 'Día siguiente',
  }), [onNext, onPrevious]);

  return {
    currentDate: viewDate,
    viewingToday: day === today,
    dayMode,
    loading,
    completionPercentage,
    completionTooltip,
    completedCount: totalCompleted,
    totalCount: totalVisible,
    deferredCount,
    navHandlers,
    goToToday,
    handleDateClick,
    datePickerOpen,
    datePickerAnchor,
    handleDatePickerClose,
    handleDateChange,
  };
}
