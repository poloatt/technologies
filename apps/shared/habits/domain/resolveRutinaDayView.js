/**
 * Vista focalizada de rutinas: cuota única por día y preview futuro (Node-safe).
 */
import { addDays, differenceInDays, isAfter, isBefore, isSameDay, startOfDay } from 'date-fns';
import { formatDateForAPI, getNormalizedToday, parseAPIDate } from '../../utils/dateUtils.js';
import { getRutinaDayMode } from '../../utils/rutinaDayMode.js';
import {
  contarCompletadosEnPeriodo,
  debesMostrarHabitoEnFecha,
  getScheduledDatesInPeriod,
  isIntervalCadenceResting,
  isPersonalizedIntervalConfig,
  isScheduledCadenciaDay,
  obtenerHistorialCompletados,
  obtenerUltimaCompletacion,
  resolvePersonalizedIntervalDays,
} from '../utils/cadenciaUtils.js';
import { resolveRutinaItemConfig } from './resolveRutinaItemConfig.js';
import { getHabitSectionItemIds, getHabitSectionKeys } from './habitSectionIds.js';
import { isHabitCompletedForHistorial } from './habitCompletionUtils.js';
import { isTurnAdvanced, resolveAdvanceTarget } from './habitAdvanceUtils.js';
import { withHistoricalFranjas } from './migrateHistoricalRutinaFranjas.js';
import { isFlexiblePeriodic, resolveFlexiblePeriodicPlan } from '../engine/habitVisibilityEngine.js';

function normalizeCadenciaDate(targetDate) {
  const fecha = targetDate instanceof Date ? new Date(targetDate) : parseAPIDate(targetDate);
  if (!fecha) return startOfDay(new Date());
  fecha.setHours(12, 0, 0, 0);
  return fecha;
}

function isDailyConfig(config = {}) {
  const tipo = (config.tipo || 'DIARIO').toUpperCase();
  const periodo = (config.periodo || 'CADA_DIA').toUpperCase();
  return tipo === 'DIARIO' || (tipo === 'PERSONALIZADO' && periodo === 'CADA_DIA');
}

function isFixedPeriodicConfig(config = {}) {
  const tipo = (config.tipo || 'DIARIO').toUpperCase();
  const periodo = (config.periodo || 'CADA_DIA').toUpperCase();
  if (isDailyConfig(config)) return false;
  const diasSemana = Array.isArray(config.diasSemana) ? config.diasSemana : [];
  const diasMes = Array.isArray(config.diasMes) ? config.diasMes : [];
  return (
    (tipo === 'SEMANAL' && diasSemana.length > 0)
    || (tipo === 'MENSUAL' && diasMes.length > 0)
    || (tipo === 'PERSONALIZADO' && periodo === 'CADA_SEMANA' && diasSemana.length > 0)
    || (tipo === 'PERSONALIZADO' && periodo === 'CADA_MES' && diasMes.length > 0)
  );
}

function countPeriodCompletions(fechaObjetivo, config, historialCompletado = []) {
  const tipo = (config.tipo || 'DIARIO').toUpperCase();
  const periodo = config.periodo || 'CADA_DIA';
  return contarCompletadosEnPeriodo(
    normalizeCadenciaDate(fechaObjetivo),
    tipo,
    periodo,
    historialCompletado,
  );
}

/**
 * Cuota activa para un día concreto (máx. 1 slot accionable/día).
 * @returns {{ show: boolean, quotaSlot: number|null, reason: 'scheduled'|'debt'|null }}
 */
export function resolveActiveQuotaForDay(fechaObjetivo, config, historialCompletado = []) {
  if (!config || config.activo === false) {
    return { show: false, quotaSlot: null, reason: null };
  }

  const fecha = normalizeCadenciaDate(fechaObjetivo);
  const frecuencia = Number(config.frecuencia || 1);

  if (isDailyConfig(config)) {
    if (isIntervalCadenceResting(fecha, config, historialCompletado)) {
      return { show: false, quotaSlot: null, reason: null };
    }

    if (isPersonalizedIntervalConfig(config)) {
      const ultima = obtenerUltimaCompletacion(historialCompletado);
      if (ultima) {
        const diasIntervalo = resolvePersonalizedIntervalDays(config);
        if (differenceInDays(fecha, ultima) >= diasIntervalo) {
          return { show: true, quotaSlot: null, reason: 'debt' };
        }
      }
    }

    return { show: true, quotaSlot: null, reason: 'scheduled' };
  }

  const completados = countPeriodCompletions(fecha, config, historialCompletado);
  if (completados >= frecuencia) {
    return { show: false, quotaSlot: null, reason: null };
  }

  const quotaSlot = completados + 1;

  if (isFixedPeriodicConfig(config)) {
    const scheduledDates = getScheduledDatesInPeriod(fecha, config).map(normalizeCadenciaDate);
    const isScheduledToday = scheduledDates.some((day) => isSameDay(day, fecha));

    if (isScheduledToday) {
      return { show: true, quotaSlot, reason: 'scheduled' };
    }

    const openSlotIndex = completados;
    const idealDay = scheduledDates[openSlotIndex];
    if (!idealDay || !isBefore(idealDay, fecha)) {
      return { show: false, quotaSlot: null, reason: null };
    }

    // N×/semana con N>2: deuda salta al próximo día programado, no rueda en días intermedios.
    if (frecuencia > 2) {
      return { show: false, quotaSlot: null, reason: null };
    }

    // 1–2×/semana: deuda rueda día a día hasta el próximo programado.
    const nextScheduled = scheduledDates.find((day) => isAfter(day, idealDay));
    let cursor = addDays(idealDay, 1);
    while (isBefore(cursor, fecha) || isSameDay(cursor, fecha)) {
      if (nextScheduled && isAfter(cursor, nextScheduled) && !isSameDay(cursor, nextScheduled)) {
        break;
      }
      if (isSameDay(cursor, fecha)) {
        return { show: true, quotaSlot, reason: 'debt' };
      }
      if (nextScheduled && isSameDay(cursor, nextScheduled)) {
        break;
      }
      cursor = addDays(cursor, 1);
    }

    return { show: false, quotaSlot: null, reason: null };
  }

  return { show: false, quotaSlot: null, reason: null };
}

/**
 * Flexible periodic: usa plan repartido por día (sin proyecciones en Luego de hoy).
 */
export function resolveFlexibleQuotaForDay(fechaObjetivo, config, rutinaForPlan, section, itemId) {
  if (!config || config.activo === false || !isFlexiblePeriodic(config)) {
    return { show: false, quotaSlot: null, reason: null };
  }

  if (!rutinaForPlan || !section || !itemId) {
    return { show: false, quotaSlot: null, reason: null };
  }

  const fecha = normalizeCadenciaDate(fechaObjetivo);
  const rutinaAtDate = {
    ...rutinaForPlan,
    fecha: formatDateForAPI(fecha),
  };

  const plan = resolveFlexiblePeriodicPlan(config, rutinaAtDate, section, itemId);
  if (!plan || plan.remainingQuota <= 0 || !plan.showToday) {
    return { show: false, quotaSlot: null, reason: null };
  }

  return {
    show: true,
    quotaSlot: plan.todayQuotaSlot ?? null,
    reason: 'scheduled',
  };
}

/** Historial recortado al día que se está evaluando (sin completados futuros). */
function clipHistorialCompletado(historialCompletado = [], fechaObjetivo) {
  const end = normalizeCadenciaDate(fechaObjetivo);
  return (historialCompletado || []).filter((fecha) => {
    const d = normalizeCadenciaDate(fecha);
    return !isAfter(d, end);
  });
}

const HIDDEN_DAY_LINK = {
  visible: false,
  quotaSlot: null,
  linkReason: null,
  isCadenciaDebt: false,
};

/** Cuota/deuda abierta anclada al «hoy» real (una sola superficie activa). */
function resolveOpenQuotaAtAnchor(
  config,
  historialCompletado,
  anchorDate,
  rutinaForPlan,
  section,
  itemId,
) {
  const anchor = normalizeCadenciaDate(anchorDate);
  const historialAtAnchor = clipHistorialCompletado(historialCompletado, anchor);

  if (isFlexiblePeriodic(config) && rutinaForPlan && section && itemId) {
    const rutinaAtAnchor = {
      ...rutinaForPlan,
      fecha: formatDateForAPI(anchor),
    };
    const plan = resolveFlexiblePeriodicPlan(config, rutinaAtAnchor, section, itemId);
    const show = Boolean(plan?.showToday && (plan?.remainingQuota ?? 0) > 0);
    return { show, quotaSlot: plan?.todayQuotaSlot ?? null, reason: show ? 'scheduled' : null };
  }

  return resolveActiveQuotaForDay(anchor, config, historialAtAnchor);
}

/** Si la cuota/deuda está abierta en el ancla, no se repite en otros días. */
function shouldSuppressForSingleActiveSurface(
  fechaObjetivo,
  anchorDate,
  openOnAnchor,
  dayMode,
  config,
) {
  if (!openOnAnchor?.show) return false;
  const fecha = normalizeCadenciaDate(fechaObjetivo);
  const anchor = normalizeCadenciaDate(anchorDate);
  if (isSameDay(fecha, anchor)) return false;

  if (dayMode === 'historical') {
    if (isDailyConfig(config)) {
      return openOnAnchor.reason === 'debt';
    }
    // Sin día fijo: se pudo hacer cualquier día, así que se ofrece también en los pasados
    if (isFlexiblePeriodic(config)) {
      return false;
    }
    return openOnAnchor.reason === 'debt';
  }
  if (dayMode === 'future') {
    return openOnAnchor.reason === 'debt';
  }
  return false;
}

/**
 * ¿El hábito está vinculado al día del registro (vista focalizada)?
 * @param {Date|string|null} [anchorDate] — «hoy» real; default getNormalizedToday()
 */
export function resolveDayLinkedQuota({
  fechaObjetivo,
  config,
  historialCompletado = [],
  rutinaForPlan = null,
  section = null,
  itemId = null,
  dayMode = 'today',
  anchorDate = null,
}) {
  if (!config || config.activo === false) {
    return HIDDEN_DAY_LINK;
  }

  const anchorToday = normalizeCadenciaDate(anchorDate || getNormalizedToday());
  const fecha = normalizeCadenciaDate(fechaObjetivo);

  // Con varios turnos por período la cuota puede seguir abierta, pero este ya se hizo
  if (isFixedPeriodicConfig(config) && isTurnAdvanced(rutinaForPlan, section, itemId, fecha)) {
    return HIDDEN_DAY_LINK;
  }

  const historialAtView = clipHistorialCompletado(historialCompletado, fecha);
  const historialAtAnchor = clipHistorialCompletado(historialCompletado, anchorToday);

  const openOnAnchor = resolveOpenQuotaAtAnchor(
    config,
    historialCompletado,
    anchorToday,
    rutinaForPlan,
    section,
    itemId,
  );
  const suppressed = shouldSuppressForSingleActiveSurface(
    fecha,
    anchorToday,
    openOnAnchor,
    dayMode,
    config,
  );

  if (dayMode === 'historical') {
    if (suppressed) {
      return HIDDEN_DAY_LINK;
    }

    if (isFlexiblePeriodic(config) && rutinaForPlan && section && itemId) {
      const rutinaAtDate = {
        ...rutinaForPlan,
        fecha: formatDateForAPI(fecha),
      };
      const plan = resolveFlexiblePeriodicPlan(config, rutinaAtDate, section, itemId);
      // El reparto sugerido solo sirve hacia adelante; atrás importa si queda cuota del período
      const visible = (plan?.remainingQuota ?? 0) > 0;
      return {
        visible,
        quotaSlot: null,
        linkReason: visible ? 'scheduled' : null,
        isCadenciaDebt: false,
      };
    }

    if (isPersonalizedIntervalConfig(config)) {
      const visible = debesMostrarHabitoEnFecha(fecha, config, historialAtView);
      return {
        visible,
        quotaSlot: null,
        linkReason: visible ? 'scheduled' : null,
        isCadenciaDebt: false,
      };
    }

    const quotaAtView = resolveActiveQuotaForDay(fecha, config, historialAtView);
    const visible = isScheduledCadenciaDay(fecha, config)
      || (quotaAtView.show && quotaAtView.reason === 'scheduled');
    return {
      visible,
      quotaSlot: visible ? quotaAtView.quotaSlot : null,
      linkReason: visible ? 'scheduled' : null,
      isCadenciaDebt: false,
    };
  }

  if (dayMode === 'future' && suppressed) {
    return HIDDEN_DAY_LINK;
  }

  if (isFlexiblePeriodic(config) && rutinaForPlan && section && itemId) {
    const flex = resolveFlexibleQuotaForDay(fechaObjetivo, config, rutinaForPlan, section, itemId);
    return {
      visible: flex.show,
      quotaSlot: flex.quotaSlot,
      linkReason: flex.reason,
      isCadenciaDebt: flex.reason === 'debt',
    };
  }

  const historialForQuota = dayMode === 'today'
    ? historialAtAnchor
    : historialAtView;
  const quota = resolveActiveQuotaForDay(fecha, config, historialForQuota);
  return {
    visible: quota.show,
    quotaSlot: quota.quotaSlot,
    linkReason: quota.reason,
    isCadenciaDebt: quota.reason === 'debt',
  };
}

/**
 * Turno que cubre hacer hoy un hábito visto en otro día (YYYY-MM-DD), o null si cuenta para hoy.
 * @see habitAdvanceUtils
 */
export function resolveDoneTodayTurn({ config, section, itemId, viewDay, today, rutinas = [] }) {
  const record = rutinas.find((r) => getRutinaDayKey(r) === today);
  const rutinaForPlan = record || {
    fecha: today,
    historial: rutinas[0]?.historial,
    advancedTurns: rutinas[0]?.advancedTurns,
  };
  const isOpenToday = isFlexiblePeriodic(config)
    ? (resolveFlexiblePeriodicPlan(config, rutinaForPlan, section, itemId)?.remainingQuota ?? 0) > 0
    : resolveDayLinkedQuota({
      fechaObjetivo: parseAPIDate(today),
      config,
      historialCompletado: obtenerHistorialCompletados(itemId, section, rutinaForPlan),
      rutinaForPlan,
      section,
      itemId,
      anchorDate: parseAPIDate(today),
    }).visible;
  return resolveAdvanceTarget({ config, viewDay, today, isOpenToday });
}

/** Merge historial de logs pasados hasta la fecha preview. */
export function mergeHistorialUpToDate(rutinas = [], targetDate, sections = []) {
  const target = normalizeCadenciaDate(parseAPIDate(targetDate) || targetDate);
  const merged = {};
  // Las rutinas del contexto comparten el mismo historial: fusionarlo una sola vez
  const seen = new Set();

  (rutinas || []).forEach((rutina) => {
    if (!rutina?.historial || seen.has(rutina.historial)) return;
    const rutinaDate = parseAPIDate(rutina.fecha);
    if (!rutinaDate || isAfter(normalizeCadenciaDate(rutinaDate), target)) return;
    seen.add(rutina.historial);

    sections.forEach((section) => {
      const sectionHist = rutina.historial[section];
      if (!sectionHist) return;
      if (!merged[section]) merged[section] = {};

      Object.entries(sectionHist).forEach(([itemId, dates]) => {
        if (!merged[section][itemId]) merged[section][itemId] = {};
        if (typeof dates === 'object' && !Array.isArray(dates)) {
          Object.entries(dates).forEach(([dateKey, value]) => {
            if (value === true) merged[section][itemId][dateKey] = true;
          });
        }
      });
    });
  });

  return merged;
}

const DRAFT_ID_PREFIX = 'draft:';

/** Id local de un día sin registro; se reemplaza por el real al guardar la primera marca. */
export function getRutinaDraftId(dateStr) {
  return `${DRAFT_ID_PREFIX}${dateStr}`;
}

export function isRutinaDraftId(id) {
  return typeof id === 'string' && id.startsWith(DRAFT_ID_PREFIX);
}

/** Día (YYYY-MM-DD) de una rutina; en borradores sale del id. */
export function getRutinaDayKey(rutina) {
  if (!rutina?.fecha) return null;
  const date = parseAPIDate(rutina.fecha);
  return date ? formatDateForAPI(date) : null;
}

/** Día pasado o de hoy sin registro: editable, y no se guarda hasta la primera marca. */
export function buildDraftRutinaForDate(params) {
  const preview = buildPreviewRutinaForDate(params);
  if (!preview) return null;
  const { isPreview: _isPreview, ...draft } = preview;
  return { ...draft, _id: getRutinaDraftId(draft.fecha), isDraft: true };
}

/**
 * Stub de rutina para preview futuro (sin persistir).
 */
export function buildPreviewRutinaForDate({
  date,
  habits = null,
  habitsPreferences = {},
  rutinas = [],
  customSections = [],
} = {}) {
  const fechaStr = formatDateForAPI(parseAPIDate(date) || date);
  if (!fechaStr) return null;

  const sections = getHabitSectionKeys(habits).length > 0
    ? getHabitSectionKeys(habits)
    : ['bodyCare', 'nutricion', 'ejercicio', 'cleaning'];

  const config = {};
  const historial = mergeHistorialUpToDate(rutinas, fechaStr, sections);
  const rutina = {
    fecha: fechaStr,
    isPreview: true,
    config,
    historial,
    advancedTurns: rutinas?.[0]?.advancedTurns,
  };

  sections.forEach((section) => {
    rutina[section] = {};
    config[section] = {};
    const itemIds = getHabitSectionItemIds(section, habits);
    itemIds.forEach((itemId) => {
      const itemConfig = resolveRutinaItemConfig(section, itemId, rutina, habitsPreferences);
      config[section][itemId] = itemConfig;
      rutina[section][itemId] = false;
    });
  });

  return rutina;
}

/**
 * Resuelve rutina efectiva: log real, borrador (hoy o pasado sin registro) o preview futuro.
 */
export function resolveEffectiveRutinaView({
  rutina,
  viewDate,
  habits = null,
  habitsPreferences = {},
  rutinas = [],
  customSections = [],
} = {}) {
  const dayMode = getRutinaDayMode(viewDate ? formatDateForAPI(viewDate) : null);
  // Un borrador en curso solo guarda lo marcado: los hábitos se arman con la configuración actual
  if (isRutinaDraftId(rutina?._id)) {
    const draft = buildDraftRutinaForDate({
      date: rutina.fecha, habits, habitsPreferences, rutinas, customSections,
    });
    const merged = { ...draft, habitDeferrals: rutina.habitDeferrals };
    getHabitSectionKeys(habits).forEach((section) => {
      merged[section] = { ...draft[section], ...rutina[section] };
    });
    return { rutina: merged, dayMode, isPreview: false, readOnly: false };
  }

  if (rutina?._id) {
    return {
      rutina: dayMode === 'historical'
        ? withHistoricalFranjas(rutina, habitsPreferences, habits)
        : rutina,
      dayMode: getRutinaDayMode(rutina.fecha),
      isPreview: false,
      readOnly: false,
    };
  }

  if (dayMode === 'historical' || dayMode === 'today') {
    return {
      rutina: buildDraftRutinaForDate({
        date: formatDateForAPI(viewDate),
        habits,
        habitsPreferences,
        rutinas,
        customSections,
      }),
      dayMode,
      isPreview: false,
      readOnly: false,
    };
  }

  if (dayMode === 'future') {
    const preview = buildPreviewRutinaForDate({
      date: formatDateForAPI(viewDate),
      habits,
      habitsPreferences,
      rutinas,
      customSections,
    });
    return {
      rutina: preview,
      dayMode: 'future',
      isPreview: true,
      readOnly: true,
    };
  }

  return { rutina: null, dayMode, isPreview: false, readOnly: false };
}

/** Historial como array de Date para un ítem. */
export function getHistorialDatesForItem(itemId, section, rutina) {
  return [...obtenerHistorialCompletados(itemId, section, rutina)];
}

/** ¿Entrada pendiente vinculada al día (post cuota única)? */
export function isEntryDayLinked(entry, rutina, rutinaForVisibility, dayMode = 'today') {
  if (!entry || !rutina) return false;

  const { config, itemId, section, itemValue, isCompleted } = entry;
  if (isCompleted || isHabitCompletedForHistorial(itemValue)) {
    return true;
  }

  const fechaRutina = parseAPIDate(rutina.fecha) || new Date();
  const historialDates = getHistorialDatesForItem(itemId, section, rutinaForVisibility);

  const link = resolveDayLinkedQuota({
    fechaObjetivo: fechaRutina,
    config,
    historialCompletado: historialDates,
    rutinaForPlan: rutinaForVisibility,
    section,
    itemId,
    dayMode,
  });

  return link.visible;
}

export function shouldHideNotTodayBucket(dayMode) {
  return dayMode === 'today' || dayMode === 'future';
}

export function shouldHideFlexibleLuegoProjections(dayMode) {
  return dayMode === 'today' || dayMode === 'future' || dayMode === 'historical';
}
