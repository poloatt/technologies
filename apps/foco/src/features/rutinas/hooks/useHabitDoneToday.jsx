import React, { useCallback, useMemo } from 'react';
import { Button } from '@mui/material';
import { useSnackbar } from 'notistack';
import { useRutinas } from '../context/RutinasContext.jsx';
import {
  buildEmptyHabitCompletionValue,
  ensureHabitCompletionShape,
  findRutinaByDateStr,
  getDoneTodayMessage,
  getRutinaDayKey,
  isHabitCompletedForHistorial,
  resolveDoneTodayTurn,
} from '@shared/habits';

/**
 * Dar por hecho hoy un hábito visto en otro día. Desde el futuro cubre ese turno; desde el
 * pasado, el registro de aquel día no cambia. Siempre avisa qué cubre y permite deshacer.
 */
export default function useHabitDoneToday(rutina) {
  const { rutinas, today, markDoneToday } = useRutinas();
  const { enqueueSnackbar, closeSnackbar } = useSnackbar();
  const viewDay = getRutinaDayKey(rutina);
  const todayRecord = useMemo(() => findRutinaByDateStr(rutinas, today), [rutinas, today]);

  const isDoneToday = useCallback(
    (section, itemId) => isHabitCompletedForHistorial(todayRecord?.[section]?.[itemId]),
    [todayRecord],
  );

  const doneToday = useCallback(async ({ section, itemId, label }, config) => {
    if (isDoneToday(section, itemId)) {
      enqueueSnackbar(`${label}: ya está hecho hoy`, { variant: 'info' });
      return;
    }
    const turn = resolveDoneTodayTurn({ config, section, itemId, viewDay, today, rutinas });
    const previous = todayRecord?.[section]?.[itemId] ?? buildEmptyHabitCompletionValue(config);
    try {
      await markDoneToday(section, itemId, ensureHabitCompletionShape(true, config), turn);
    } catch {
      // El contexto ya revierte la marca y avisa
      return;
    }
    enqueueSnackbar(getDoneTodayMessage({ label, config, turn, fromFuture: viewDay > today }), {
      variant: 'success',
      autoHideDuration: 6000,
      action: (key) => (
        <Button
          size="small"
          onClick={() => {
            closeSnackbar(key);
            markDoneToday(section, itemId, previous).catch(() => {});
          }}
        >
          Deshacer
        </Button>
      ),
    });
  }, [closeSnackbar, enqueueSnackbar, isDoneToday, markDoneToday, rutinas, today, todayRecord, viewDay]);

  return { doneToday, isDoneToday };
}
