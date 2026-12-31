/**
 * Adelantos: un hábito hecho hoy que salda un turno de otro día.
 *
 * Se guarda en el registro del día en que se hizo: habitAdvances[section][itemId] = 'YYYY-MM-DD'
 * (el turno cubierto). El día cubierto no se crea ni se modifica.
 */
import { format, isSameMonth, isSameWeek } from 'date-fns';
import { es } from '../../utils/localeEs.js';
import { formatDateForAPI, parseAPIDate } from '../../utils/dateUtils.js';
import {
  CADENCIA_WEEK_STARTS_ON,
  getScheduledDatesInPeriod,
  isPersonalizedIntervalConfig,
} from '../utils/cadenciaUtils.js';
import { isHabitCompletedForHistorial } from './habitCompletionUtils.js';

function cadenceOf(config = {}) {
  const tipo = (config.tipo || 'DIARIO').toUpperCase();
  const periodo = (config.periodo || 'CADA_DIA').toUpperCase();
  return { tipo, periodo };
}

/** Un hábito de todos los días no se adelanta: el de mañana se confundiría con el de hoy. */
export function isHabitAdvanceable(config) {
  if (!config || config.activo === false) return false;
  const { tipo, periodo } = cadenceOf(config);
  if (tipo === 'DIARIO') return false;
  return !(tipo === 'PERSONALIZADO' && periodo === 'CADA_DIA' && Number(config.frecuencia || 1) <= 1);
}

function isMonthly(config) {
  const { tipo, periodo } = cadenceOf(config);
  return tipo === 'MENSUAL' || (tipo === 'PERSONALIZADO' && periodo === 'CADA_MES');
}

function isSamePeriod(config, a, b) {
  return isMonthly(config)
    ? isSameMonth(a, b)
    : isSameWeek(a, b, { weekStartsOn: CADENCIA_WEEK_STARTS_ON });
}

/**
 * Turno que cubre un hábito hecho hoy desde la vista de un día futuro.
 * Lo que se debe hoy va primero: si hoy tiene un turno abierto, no se adelanta nada.
 *
 * @param {object} params
 * @param {object} params.config
 * @param {string} params.viewDay — día futuro (YYYY-MM-DD) desde el que se marcó
 * @param {string} params.today — YYYY-MM-DD
 * @param {boolean} params.isOpenToday — ¿hay un turno pendiente hoy?
 * @returns {string|null} día del turno cubierto, o null si la marca cuenta para hoy
 */
export function resolveAdvanceTarget({ config, viewDay, today, isOpenToday }) {
  if (!isHabitAdvanceable(config) || !(viewDay > today) || isOpenToday) return null;
  // «Cada N días» vuelve a contar desde la última vez: no hay un turno fijo que cubrir
  if (isPersonalizedIntervalConfig(config)) return null;

  const view = parseAPIDate(viewDay);
  const scheduled = getScheduledDatesInPeriod(view, config).map((date) => formatDateForAPI(date));
  if (scheduled.length === 0) {
    // Sin día fijo, dentro del mismo período la marca de hoy ya descuenta la cuota
    return isSamePeriod(config, view, parseAPIDate(today)) ? null : viewDay;
  }
  // Un turno sin hacer se arrastra a los días siguientes: cubrir el turno, no el arrastre
  const turn = scheduled.filter((day) => day <= viewDay).pop() || viewDay;
  return turn > today ? turn : null;
}

/** Día al que se atribuye una marca al contar la cuota del período. */
export function getCompletionTurnDay(rutina, section, itemId, dayKey) {
  return rutina?.habitAdvances?.[section]?.[itemId] || dayKey;
}

/** Turnos cubiertos por adelantado: [section][itemId][turno] = día en que se hizo. */
export function buildAdvancedTurns(rutinas = []) {
  const turns = {};
  rutinas.forEach((rutina) => {
    Object.entries(rutina?.habitAdvances || {}).forEach(([section, items]) => {
      Object.entries(items || {}).forEach(([itemId, turn]) => {
        if (!turn || !isHabitCompletedForHistorial(rutina[section]?.[itemId])) return;
        turns[section] ??= {};
        turns[section][itemId] ??= {};
        turns[section][itemId][turn] = formatDateForAPI(parseAPIDate(rutina.fecha));
      });
    });
  });
  return turns;
}

/** ¿El turno de ese mismo día ya se hizo por adelantado? */
export function isTurnAdvanced(rutina, section, itemId, date) {
  const turns = rutina?.advancedTurns?.[section]?.[itemId];
  return Boolean(turns?.[formatDateForAPI(date)]);
}

/** Día en que se hizo por adelantado el turno del período de la rutina, o null. */
export function getAdvancedDoneDay(rutina, section, itemId, config) {
  const turns = rutina?.advancedTurns?.[section]?.[itemId];
  const date = parseAPIDate(rutina?.fecha);
  if (!turns || !date) return null;
  const turn = Object.keys(turns).sort().find((day) => isSamePeriod(config, parseAPIDate(day), date));
  return turn ? turns[turn] : null;
}

function formatTurn(day) {
  return format(parseAPIDate(day), "EEEE d 'de' MMMM", { locale: es });
}

/** Aviso al marcar hoy desde otro día: qué se marcó y qué turno cubre. */
export function getDoneTodayMessage({ label, config, turn = null, fromFuture = false }) {
  const done = `${label}: hecho hoy`;
  if (turn) {
    if (getScheduledDatesInPeriod(parseAPIDate(turn), config).length > 0) return `${done}. Cubre el ${formatTurn(turn)}.`;
    return `${done}. Cubre la cuota ${isMonthly(config) ? `de ${format(parseAPIDate(turn), 'MMMM', { locale: es })}` : 'de esa semana'}.`;
  }
  if (!fromFuture) return done;
  if (isPersonalizedIntervalConfig(config)) return `${done}. Vuelve a contar desde hoy.`;
  return `${done}. Cubre lo pendiente de ${isMonthly(config) ? 'este mes' : 'esta semana'}.`;
}
