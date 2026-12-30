import { format } from 'date-fns';
import { es } from '../../utils/localeEs.js';
import { formatDateForAPI, getNormalizedToday, parseAPIDate } from '../../utils/dateUtils.js';
import { normalizeTimeOfDay, VALID_TIME_OF_DAY } from '../../utils/timeOfDayUtils.js';
import { buildRutinaGlobalDoneItems, groupRutinaHabitsByCadence } from '../desktop/rutinaCadenceUtils.js';
import {
  isHabitHorarioCompleted,
  isHabitMarkedCompleteForConfig,
  isHabitValueObject,
} from '../domain/habitCompletionUtils.js';
import { isHabitCompletedOnRutinaDay } from '../desktop/rutinaDesktopUtils.js';
import { isHabitHiddenByDeferral } from './rutinaPostponeUtils.js';
import { getRutinaDayMode } from '../../utils/rutinaDayMode.js';
import { isFlexiblePeriodic } from '../engine/habitVisibilityEngine.js';

export {
  getRutinaDayMode,
  isRutinaHistorical,
  isRutinaToday,
  isRutinaFuturePreview,
} from '../../utils/rutinaDayMode.js';

function isDailyCadenceConfig(config = {}) {
  const tipo = (config?.tipo || 'DIARIO').toUpperCase();
  const periodo = (config?.periodo || 'CADA_DIA').toUpperCase();
  return tipo === 'DIARIO' || (tipo === 'PERSONALIZADO' && periodo === 'CADA_DIA');
}

function resolveEffectiveDailyHorarios(config = {}, itemValue) {
  const fromConfig = normalizeTimeOfDay(config?.horarios);
  if (fromConfig.length > 0) return fromConfig;
  if (isHabitValueObject(itemValue)) {
    return VALID_TIME_OF_DAY.filter((h) => Object.prototype.hasOwnProperty.call(itemValue, h));
  }
  return [];
}

/**
 * Hábitos de un día (pasado o futuro), siempre en el mismo orden. Cada hábito aparece una vez,
 * con las franjas de ese día en `franjas` (vacío si no tiene) y `done` si las tiene todas hechas.
 */
export function listDayHabitEntries({ rutina, cadenceBuckets = [], allRutinas = [] }) {
  const { visibleItems } = calculateDayLinkedVisibleItems(rutina, null, {}, {
    cadenceBuckets, allRutinas, includeOptional: true,
  });
  const keyOf = ({ section, itemId }) => `${section}:${itemId}`;
  const visibleByHabit = new Map();
  visibleItems.forEach((item) => {
    visibleByHabit.set(keyOf(item), [...(visibleByHabit.get(keyOf(item)) || []), item]);
  });

  return cadenceBuckets.flatMap((bucket) => bucket.items || []).flatMap((entry) => {
    const visible = visibleByHabit.get(keyOf(entry));
    if (!visible) return [];
    return [{
      ...entry,
      franjas: visible.map((item) => item.franjaKey).filter(Boolean),
      done: visible.every((item) => item.isCompleted),
    }];
  });
}

/**
 * Separa los hábitos de un día en pendientes (van con su rutina) y hechos (sección Hecho).
 * En el futuro, hechos son los que ya cumplieron la cuota del período al que pertenece ese día.
 */
export function splitDayHabitEntries(params) {
  const entries = listDayHabitEntries(params);
  const pending = entries.filter((entry) => !entry.done);
  const done = entries.filter((entry) => entry.done);
  if (getRutinaDayMode(params.rutina?.fecha) !== 'future') return { pending, done };

  const listed = new Set(entries.map(({ section, itemId }) => `${section}:${itemId}`));
  const byQuota = buildRutinaGlobalDoneItems(params.cadenceBuckets, params.rutina)
    .filter(({ section, itemId }) => !listed.has(`${section}:${itemId}`));
  return { pending, done: [...done, ...byQuota] };
}

/**
 * Ítems/franjas visibles vinculados al día (hoy e histórico).
 * - Cuenta por franja (slot) en hábitos diarios multi-franja.
 * - Excluye hábitos/franjas diferidos (pospuestos, empujados o ignorados).
 * - Excluye cuotas periódicas cumplidas en otros días (doneByQuota).
 */
export function calculateDayLinkedVisibleItems(
  rutina,
  customHabits = null,
  habitsPreferences = {},
  options = {},
) {
  if (!rutina) {
    return { visibleItems: [], completedItems: [], deferredCount: 0 };
  }

  const {
    customSections = [], allRutinas = [], includeOptional = false, cadenceBuckets = null,
  } = options || {};

  const buckets = cadenceBuckets ?? groupRutinaHabitsByCadence({
    rutina,
    habits: customHabits,
    habitsPreferences,
    customSections,
    iconsMap: null,
  });

  const isHistorical = getRutinaDayMode(rutina.fecha) === 'historical';
  const visibleItems = [];
  const completedItems = [];
  const seen = new Set();
  let deferredCount = 0;

  buckets.forEach((bucket) => {
    const taggedEntries = [
      ...(bucket.today || []).map((entry) => ({ entry, fromDone: false })),
      ...(bucket.done || []).map((entry) => ({ entry, fromDone: true })),
    ];

    taggedEntries.forEach(({ entry, fromDone }) => {
      const key = `${entry.section}:${entry.itemId}`;
      if (seen.has(key)) return;
      seen.add(key);

      const itemValue = rutina?.[entry.section]?.[entry.itemId];
      const isDaily = isDailyCadenceConfig(entry.config);
      const dailyHorarios = isDaily
        ? resolveEffectiveDailyHorarios(entry.config, itemValue)
        : [];

      const markedOnDay = dailyHorarios.length > 0
        ? dailyHorarios.some((h) => isHabitHorarioCompleted(itemValue, h))
        : isHabitCompletedOnRutinaDay({
          config: entry.config,
          itemValue,
          itemId: entry.itemId,
          section: entry.section,
          rutina,
        });

      // Excluir hábitos en bucket.done cuya cuota se cerró otro día sin marca en esta fecha.
      if (fromDone && !markedOnDay) {
        return;
      }

      if (dailyHorarios.length > 0) {
        dailyHorarios.forEach((franja) => {
          const isCompleted = isHabitHorarioCompleted(itemValue, franja);
          if (
            !isCompleted
            && isHabitHiddenByDeferral({
              rutina,
              section: entry.section,
              itemId: entry.itemId,
              franja,
              allRutinas,
            })
          ) {
            deferredCount += 1;
            return;
          }

          visibleItems.push({
            section: entry.section,
            itemId: entry.itemId,
            franjaKey: franja,
            isCompleted,
          });
          if (isCompleted) {
            completedItems.push({
              section: entry.section,
              itemId: entry.itemId,
              franjaKey: franja,
            });
          }
        });
        return;
      }

      const isCompleted = isHabitMarkedCompleteForConfig(entry.config, itemValue);
      // En un día pasado, un hábito sin día fijo se ofrece pero no era obligatorio ese día
      const isOptional = isHistorical && !isCompleted && isFlexiblePeriodic(entry.config);
      if (isOptional && !includeOptional) return;

      if (
        !isCompleted
        && isHabitHiddenByDeferral({
          rutina,
          section: entry.section,
          itemId: entry.itemId,
          allRutinas,
        })
      ) {
        deferredCount += 1;
        return;
      }

      visibleItems.push({ section: entry.section, itemId: entry.itemId, isCompleted });
      if (isCompleted) {
        completedItems.push({ section: entry.section, itemId: entry.itemId });
      }
    });
  });

  return { visibleItems, completedItems, deferredCount };
}

export function getRutinaCompletionStats(
  rutina,
  customHabits = null,
  habitsPreferences = {},
  options = {},
) {
  if (!rutina) {
    return { percentage: 0, completed: 0, total: 0, deferredCount: 0 };
  }

  const dayMode = options?.today !== undefined
    ? getRutinaDayMode(rutina.fecha, options.today)
    : getRutinaDayMode(rutina.fecha);

  if (dayMode === 'future' || rutina.isPreview) {
    return { percentage: 0, completed: 0, total: 0, deferredCount: 0 };
  }

  const { visibleItems, completedItems, deferredCount } = calculateDayLinkedVisibleItems(
    rutina,
    customHabits,
    habitsPreferences,
    options,
  );
  const total = visibleItems.length;
  const completed = completedItems.length;
  const percentage = total > 0
    ? Math.min(100, Math.max(0, Math.round((completed / total) * 100)))
    : 0;

  return {
    percentage,
    completed,
    total,
    deferredCount,
  };
}

export function formatRutinaDayLabel(fecha) {
  if (!fecha) return '';
  try {
    return format(parseAPIDate(fecha), 'EEE d MMM yy', { locale: es });
  } catch {
    return '';
  }
}

export function formatRutinaDaySubtitle({ fecha, percentage }) {
  const dateLabel = formatRutinaDayLabel(fecha);
  const pctLabel = typeof percentage === 'number' ? `${percentage}%` : '—';
  return [dateLabel, pctLabel].filter(Boolean).join(' · ');
}

export function findRutinaByDateStr(rutinas = [], dateStr) {
  if (!dateStr || !Array.isArray(rutinas)) return null;
  return rutinas.find((r) => {
    try {
      return formatDateForAPI(parseAPIDate(r.fecha)) === dateStr;
    } catch {
      return false;
    }
  }) ?? null;
}

export function resolveHabitConfigApplyFrom(rutinaOrDate, today = getNormalizedToday()) {
  const fallback = formatDateForAPI(today);
  if (!rutinaOrDate) return fallback;
  const raw = rutinaOrDate?.fecha ?? rutinaOrDate;
  try {
    return formatDateForAPI(parseAPIDate(raw));
  } catch {
    return fallback;
  }
}

export function isForwardConfigScope(scope) {
  const normalized = (scope || 'forward').toString().toLowerCase();
  return normalized === 'forward' || normalized === 'today';
}
