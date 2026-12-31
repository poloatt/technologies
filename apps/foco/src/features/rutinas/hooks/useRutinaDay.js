import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRutinas } from '../context/RutinasContext.jsx';
import { useHabits } from '../../habits/context/HabitsContext.jsx';
import useHabitsPreferences from '../../habits/hooks/useHabitsPreferences.js';
import { parseAPIDate } from '@shared/utils/dateUtils';
import { findRutinaByDateStr, resolveEffectiveRutinaView } from '@shared/habits';

const NO_PREFS = {};

/**
 * Todo lo necesario para mostrar un día (YYYY-MM-DD). Verlo no crea su registro:
 * un día pasado vacío se muestra como borrador y se guarda con la primera marca.
 */
export default function useRutinaDay(day) {
  const {
    rutinas, today, error, isDayKnown, historyReady, loadDay, fetchRutinas,
  } = useRutinas();
  const { habits, customSections } = useHabits();
  const { habitsPreferences, prefsReady } = useHabitsPreferences();
  const habitPrefs = (prefsReady && habitsPreferences) || NO_PREFS;
  const [failedDay, setFailedDay] = useState(null);

  const record = useMemo(() => findRutinaByDateStr(rutinas, day), [rutinas, day]);
  const known = day > today || isDayKnown(day);
  const shouldLoad = !known && historyReady && failedDay !== day;

  useEffect(() => {
    if (!shouldLoad) return;
    loadDay(day).catch(() => setFailedDay(day));
  }, [shouldLoad, loadDay, day]);

  const retry = useCallback(() => {
    setFailedDay(null);
    if (!historyReady) fetchRutinas();
  }, [historyReady, fetchRutinas]);

  const view = useMemo(() => (known ? resolveEffectiveRutinaView({
    rutina: record,
    viewDate: parseAPIDate(day),
    habits,
    habitsPreferences: habitPrefs,
    rutinas,
    customSections,
  }) : null), [known, record, day, habits, habitPrefs, rutinas, customSections]);

  return {
    rutina: view?.rutina ?? null,
    dayMode: view?.dayMode ?? 'empty',
    isPreview: Boolean(view?.isPreview),
    readOnly: Boolean(view?.readOnly),
    loading: !known,
    failed: !known && (failedDay === day || (!historyReady && Boolean(error))),
    retry,
    habits,
    habitPrefs,
    customSections,
    rutinas,
  };
}
