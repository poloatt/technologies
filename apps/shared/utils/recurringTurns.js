/** Recurrentes en «Luego»: una fila por cada una, con su frecuencia y los turnos que siguen. */
import { differenceInCalendarDays, differenceInCalendarMonths, isSameDay } from 'date-fns';
import { formatTaskWeekday, getAgendaDate, getTaskRowScheduleLines } from './agendaRules.js';

/** Turno que toca según la serie pero todavía no es una tarea: solo se muestra. */
export const isPlannedTurn = (task) => Boolean(task?.previsto);

/** Google da a cada repetición de un evento el id del evento y su fecha: `abc_20270102T180000Z`. */
const EVENT_INSTANCE = /^(.+?)(?:_R\d{8}(?:T\d{6})?)?_\d{8}(?:T\d{4,6}Z?)?$/;

/** Identifica la recurrente a la que pertenece una tarea o un evento, o null si no se repite. */
export function getRecurrenceKey(task) {
  const [, eventId] = String(task?.googleCalendarSync?.googleEventId || '').match(EVENT_INSTANCE) || [];
  if (eventId) return `evento:${eventId}`;
  // Sin serie en Foco, pero reconocida por su historial en Google
  if (task?.recurrenciaId) return `tarea:${task.recurrenciaId}`;
  const serieId = task?.serieId?._id ?? task?.serieId;
  return serieId ? `serie:${serieId}` : null;
}

/** De los turnos previstos de cada recurrente queda solo el primero después de `day`. */
export function keepNextPlannedTurn(tasks, day) {
  const next = new Map();
  tasks.filter((t) => isPlannedTurn(t) && differenceInCalendarDays(getAgendaDate(t), day) > 0)
    .forEach((t) => {
      const key = getRecurrenceKey(t);
      if (!next.has(key) || getAgendaDate(t) < getAgendaDate(next.get(key))) next.set(key, t);
    });
  return tasks.filter((t) => !isPlannedTurn(t) || next.get(getRecurrenceKey(t)) === t);
}

/** Turnos previstos para `day`, salvo los que ya tienen su tarea entre las de ese día. */
export function getPlannedTurnsOn(tasks, day, delDia = []) {
  const taken = new Set(delDia.map(getRecurrenceKey).filter(Boolean));
  return tasks.filter((t) => (
    isPlannedTurn(t) && isSameDay(getAgendaDate(t), day) && !taken.has(getRecurrenceKey(t))
  ));
}

const every = (n, one, many) => (n === 1 ? `Cada ${one}` : `Cada ${n} ${many}`);

/** «Cada 2 semanas», a partir de la regla de una serie. */
export function describeRrule(rrule) {
  const part = (name) => String(rrule || '').match(new RegExp(`${name}=(\\w+)`, 'i'))?.[1];
  const unit = {
    DAILY: ['día', 'días'], WEEKLY: ['semana', 'semanas'], MONTHLY: ['mes', 'meses'], YEARLY: ['año', 'años'],
  }[part('FREQ')?.toUpperCase()];
  return unit ? every(Number(part('INTERVAL')) || 1, ...unit) : null;
}

/** Google no envía la regla de un evento: se deduce si al menos tres fechas llevan el mismo ritmo. */
function describeDates(dates) {
  const gapsOf = (diff) => dates.slice(1).map((date, i) => diff(date, dates[i]));
  const same = (gaps) => gaps.length >= 2 && gaps[0] > 0 && gaps.every((gap) => gap === gaps[0]);
  const days = gapsOf(differenceInCalendarDays);
  if (same(days)) return days[0] % 7 === 0 ? every(days[0] / 7, 'semana', 'semanas') : every(days[0], 'día', 'días');
  const months = gapsOf(differenceInCalendarMonths);
  if (!same(months) || dates.some((date) => date.getDate() !== dates[0].getDate())) return null;
  return months[0] % 12 === 0 ? every(months[0] / 12, 'año', 'años') : every(months[0], 'mes', 'meses');
}

/**
 * Deja cada recurrente en una sola fila, la de su turno más próximo. Cada grupo suma
 * `repeticiones`: Map(tarea → { frecuencia, siguientes }). Los grupos que quedan vacíos se quitan.
 */
export function collapseRecurring(groups) {
  const byKey = new Map();
  groups.flatMap(({ tareas }) => tareas).forEach((task) => {
    const key = getRecurrenceKey(task);
    if (key) byKey.set(key, [...(byKey.get(key) || []), task]);
  });
  const repeticiones = new Map();
  const hidden = new Set();
  byKey.forEach((turnos, key) => {
    const [first, ...siguientes] = turnos;
    const rrule = turnos.find((t) => t.recurrencia)?.recurrencia;
    // La fila de una serie que ya no se repite es una tarea más
    if (!rrule && !siguientes.length && key.startsWith('serie:')) return;
    siguientes.forEach((task) => hidden.add(task));
    repeticiones.set(first, {
      frecuencia: describeRrule(rrule) || describeDates(turnos.map(getAgendaDate)) || 'Se repite',
      siguientes,
    });
  });
  return groups
    .map((group) => ({ ...group, tareas: group.tareas.filter((task) => !hidden.has(task)), repeticiones }))
    .filter(({ tareas }) => tareas.length > 0);
}

const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

/** Todos los turnos caen el mismo día de la semana, que es el único de la regla. */
function isSingleWeekday(turnos) {
  const [day, ...rest] = turnos.map((t) => getAgendaDate(t).getDay());
  const byDay = turnos.map((t) => String(t.recurrencia || '').match(/BYDAY=([\w,+-]+)/i)?.[1]).find(Boolean);
  return rest.every((d) => d === day) && (!byDay || byDay.toUpperCase() === WEEKDAYS[day]);
}

/**
 * Cuándo toca una recurrente, en un renglón: «Cada Mié · 12:30h», «Sáb 2 · 15h · cada 4 sem».
 * La fecha se omite si es semanal o diaria y está `cerca` (hasta la semana próxima): la dice la sección.
 */
export function formatRecurringSchedule(task, { frecuencia, siguientes = [] }, { now, formatDay, cerca = false } = {}) {
  const lines = (options) => getTaskRowScheduleLines(task, { ...options, recurrente: true }).filter(Boolean);
  const weekly = frecuencia === 'Cada semana' && isSingleWeekday([task, ...siguientes]);
  if (cerca && (weekly || frecuencia === 'Cada día')) {
    const cadence = weekly ? `Cada ${formatTaskWeekday(getAgendaDate(task)).split(' ')[0]}` : frecuencia;
    // Con otro día como referencia, el turno siempre lleva el suyo, que aquí es la frecuencia
    return lines({ now: new Date(0), formatDay: () => cadence }).join(' · ');
  }
  const every = frecuencia.startsWith('Cada') && frecuencia.toLowerCase().replace(/semanas?/, 'sem');
  const text = [...lines({ now, formatDay }), every].filter(Boolean).join(' · ') || frecuencia;
  return text[0].toUpperCase() + text.slice(1);
}

/** Todo lo que se puede abrir desde los grupos: sus filas y los turnos plegados en ellas. */
export function getUpcomingItems(groups = []) {
  return (groups || []).flatMap(({ tareas, repeticiones }) => (
    tareas.flatMap((task) => [task, ...(repeticiones?.get(task)?.siguientes || [])])
  ));
}
