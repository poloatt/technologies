import {
  addDays, addMonths, differenceInCalendarDays, endOfMonth, endOfWeek, format, isSameDay,
} from 'date-fns';
// Funciones de fecha sin date-fns (compartidas con el backend vía googleTasksScheduleNotes.js)
import {
  isDateOnlyDueRaw,
  isDateOnlyDueInstant,
  parseTaskDate,
  normalizeDateOnlyDue,
} from './taskDateUtils.js';
import { getNormalizedToday } from './dateUtils.js';
import { formatTaskCardSchedule, formatTaskDay, getTaskTimedBlock } from './taskCardDateRules.js';

export { isDateOnlyDueRaw, isDateOnlyDueInstant, parseTaskDate, normalizeDateOnlyDue };

/**
 * Reglas de agenda (lo de un día y lo que viene después) basadas en best practices:
 * - `due` representa el compromiso (lo que vence).
 * - `start` representa disponibilidad (fallback cuando no hay due).
 *
 * Glosario: @see agendaTerminology
 *
 * Nota: las tareas pueden traer hora (ISO con `T`), por lo que NO usamos `parseAPIDate`.
 */

export const isTaskCompleted = (t) => {
  if (!t) return false;
  if (t.completada === true || t.completada === 'true') return true;
  const estado = String(t.estado || '').toUpperCase();
  if (estado === 'COMPLETADA') return true;
  const gCompleted = t.googleTasksSync?.completed;
  if (gCompleted instanceof Date) return !Number.isNaN(gCompleted.getTime());
  if (typeof gCompleted === 'string' && gCompleted.trim()) return true;
  return false;
};

export const isTaskCancelled = (t) => {
  if (!t) return false;
  return String(t.estado || '').toUpperCase() === 'CANCELADA';
};

/** Completadas o canceladas: visibles en Archivo, no en listas activas. */
export const isTaskArchived = (t) => isTaskCompleted(t) || isTaskCancelled(t);

export const getTaskStart = (t) =>
  parseTaskDate(t?.fechaInicio || t?.inicio || t?.start);

export const getTaskDue = (t) => {
  const due = parseTaskDate(
    t?.fechaVencimiento || t?.vencimiento || t?.dueDate || t?.fecha,
  );
  if (due) return due;
  if (String(t?.tipo || '').toUpperCase() === 'EVENTO') {
    return parseTaskDate(t?.fechaFin);
  }
  return null;
};

const formatTime = (date) => format(date, 'HH:mm');

export const isEventTask = (t) => String(t?.tipo || '').toUpperCase() === 'EVENTO';

/** Importado de Google Calendar: solo lectura, no se completa ni se atrasa. */
export const isGoogleCalendarEvent = (t) =>
  isEventTask(t) && Boolean(t.googleCalendarSync?.googleEventId);

/** Inicio del día de calendario (prefs TZ por defecto; `now` inyectable en tests). */
export const getStartOfToday = (now = getNormalizedToday()) =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

/**
 * Ancla de agenda:
 * - Si hay due -> due manda.
 * - Si no hay due -> start.
 * - Si no hay fechas -> null.
 */
export const getAnchorDate = (task) => {
  const due = getTaskDue(task);
  if (due) return due;
  const start = getTaskStart(task);
  return start || null;
};

/**
 * Inicio y fin de un evento, o null si no tiene fecha.
 * Con inicio y fin, las horas se leen tal cual: 09:00 en UTC-3 es `T12:00Z`, que en una tarea
 * significa «sin hora». Los de todo el día de Google guardan el día en UTC; los propios van de
 * 00:00 a 23:59. `exact` es false si solo se conoce el día.
 */
export const getEventSpan = (event) => {
  const isGoogle = isGoogleCalendarEvent(event);
  const start = new Date(event?.fechaInicio || NaN);
  const end = new Date(event?.fechaFin || (isGoogle && event.fechaInicio) || NaN);
  if (isGoogle ? Number.isNaN(start.getTime()) : !(end > start)) {
    const day = getTaskStart(event) || getTaskDue(event);
    return day && {
      start: day, end: parseTaskDate(event.fechaFin) || getTaskDue(event) || day, allDay: false, exact: false,
    };
  }
  if (isGoogle && event.googleCalendarSync.allDay) {
    const toDay = (date) => new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
    return { start: toDay(start), end: toDay(end), allDay: true, exact: true };
  }
  const allDay = !isGoogle && formatTime(start) === '00:00' && formatTime(end) === '23:59';
  return { start, end, allDay, exact: true };
};

/** Último día que ocupa: si termina a medianoche, el siguiente no cuenta. */
const getEventLastDay = ({ start, end }) => (end > start ? new Date(end.getTime() - 1) : start);

const isEventOnDay = (event, day) => {
  const span = getEventSpan(event);
  return Boolean(span)
    && differenceInCalendarDays(span.start, day) <= 0
    && differenceInCalendarDays(getEventLastDay(span), day) >= 0;
};

/** Primero los de todo el día y después por hora de inicio. */
const byEventStart = (a, b) => {
  const [spanA, spanB] = [getEventSpan(a), getEventSpan(b)];
  return Number(spanB.allDay) - Number(spanA.allDay) || spanA.start - spanB.start;
};

/** Fecha u horario completos, con la hora de fin. El día se omite si es hoy; `formatDay` cambia cómo se escribe. */
export const formatTaskRowSchedule = (task, now = getNormalizedToday(), formatDay = formatTaskDay) => {
  const span = isEventTask(task) ? getEventSpan(task) : null;
  if (!span?.exact) return getAnchorDate(task) ? formatTaskCardSchedule(task, { now, formatDay }) : '';
  const { start, end, allDay } = span;
  const lastDay = getEventLastDay(span);
  if (!isSameDay(start, lastDay)) {
    const moment = (date) => (allDay ? formatDay(date) : `${formatDay(date)} ${formatTime(date)}`);
    return `${moment(start)} – ${moment(end)}`;
  }
  const day = isSameDay(start, now) ? '' : formatDay(start);
  if (allDay) return day || 'Todo el día';
  const time = end > start ? `${formatTime(start)} – ${formatTime(end)}` : formatTime(start);
  return [day, time].filter(Boolean).join(' · ');
};

/** «30m», «1h», «1h 45m». */
const formatDuration = (start, end) => {
  const minutes = Math.round((end - start) / 60000);
  return [minutes >= 60 && `${Math.floor(minutes / 60)}h`, minutes % 60 && `${minutes % 60}m`].filter(Boolean).join(' ');
};

/**
 * Fecha u horario de una fila, por líneas y sin la hora de fin: «Jue 14 · 12:40 (1h 45m)».
 * En una recurrente de «Luego» el día y la hora van aparte: «Mié 6» y «12:30h» (ver `formatRecurringSchedule`).
 */
export const getTaskRowScheduleLines = (task, { now = getNormalizedToday(), formatDay = formatTaskDay, recurrente = false } = {}) => {
  const span = isEventTask(task) ? getEventSpan(task) : null;
  const block = span?.exact ? !span.allDay && span.end - span.start < 86400000 && span : getTaskTimedBlock(task);
  if (!block) return [formatTaskRowSchedule(task, now, formatDay)];
  const { start, end } = block;
  const day = isSameDay(start, now) ? '' : formatDay(start);
  const time = formatTime(start);
  if (recurrente) return [day, `${time.replace(/:00$/, '')}h`].filter(Boolean);
  return [[day, end > start ? `${time} (${formatDuration(start, end)})` : time].filter(Boolean).join(' · ')];
};

export const getAgendaSortKey = (task) => getAnchorDate(task);

/** Cuándo se completó. Las antiguas sin ese dato cuentan en el día para el que estaban previstas. */
export const getTaskCompletionDate = (task) => (
  isTaskCompleted(task)
    ? parseTaskDate(task.completadaEn || task.googleTasksSync?.completed) || getAnchorDate(task)
    : null
);

const shortDate = (date) => {
  const sameYear = date.getFullYear() === getNormalizedToday().getFullYear();
  return sameYear ? formatTaskDay(date) : `${formatTaskDay(date)} ${String(date.getFullYear()).slice(-2)}`;
};

/** Fecha de una completada: el día en que se completó y, si se creó antes, los dos («25 Dic → 28 Dic»). */
export const formatTaskCompletion = (task) => {
  const done = getTaskCompletionDate(task);
  if (!done) return '';
  const created = parseTaskDate(task.createdAt);
  return created && getStartOfToday(created) < getStartOfToday(done)
    ? `${shortDate(created)} → ${shortDate(done)}`
    : shortDate(done);
};

const getTaskDelayDays = (task, now) => {
  if (isGoogleCalendarEvent(task)) return 0;
  const due = getTaskDue(task) || parseTaskDate(task?.fechaFin);
  return due && !isTaskArchived(task) ? Math.max(0, differenceInCalendarDays(now, due)) : 0;
};

/** Pendiente que venció antes de hoy; las de hoy y las futuras todavía no. */
export const isTaskOverdue = (task, now = getNormalizedToday()) => getTaskDelayDays(task, now) > 0;

/** Atraso de una pendiente vencida («3 días»); vacío si no está atrasada. */
export const formatTaskDelay = (task, now = getNormalizedToday()) => {
  const days = getTaskDelayDays(task, now);
  if (days < 1) return '';
  return days === 1 ? '1 día' : `${days} días`;
};

/**
 * Día de una cancelada: cuando se canceló o, si no se sabe, el previsto. Null para las que quitó
 * la sincronización porque se borraron en Google: no las canceló el usuario.
 */
const getTaskCancellationDate = (task) => (
  parseTaskDate(task.canceladaEn)
  || (task.googleTasksSync?.syncStatus === 'unlinked' ? null : getAnchorDate(task))
);

/** Lo de un día: sus eventos, las tareas previstas aún pendientes y lo que se completó o canceló. */
export const getTasksForDay = (tasks, day) => {
  const eventos = [];
  const pendientes = [];
  const completadas = [];
  const canceladas = [];
  (Array.isArray(tasks) ? tasks : []).forEach((task) => {
    if (isTaskCancelled(task)) {
      const cancelled = getTaskCancellationDate(task);
      if (cancelled && isSameDay(cancelled, day)) canceladas.push(task);
      return;
    }
    if (isTaskCompleted(task)) {
      const done = getTaskCompletionDate(task);
      if (done && isSameDay(done, day)) completadas.push(task);
      return;
    }
    if (isEventTask(task)) {
      if (isEventOnDay(task, day)) eventos.push(task);
      return;
    }
    const anchor = getAnchorDate(task);
    if (anchor && isSameDay(anchor, day)) pendientes.push(task);
  });
  const byTime = (a, b) => getAnchorDate(a) - getAnchorDate(b);
  return {
    eventos: eventos.sort(byEventStart),
    pendientes: pendientes.sort(byTime),
    completadas: completadas.sort(byTime),
    canceladas: canceladas.sort(byTime),
  };
};

/** Un evento cuenta desde que empieza; una tarea, desde que vence. */
export const getAgendaDate = (task) => (isEventTask(task) && getEventSpan(task)?.start) || getAnchorDate(task);
const byAgendaDate = (a, b) => (getAgendaDate(a) || 0) - (getAgendaDate(b) || 0);
const isActive = (task) => !isTaskArchived(task) && task?.googleTasksSync?.syncStatus !== 'unlinked';

/** Días que faltan desde `day` (0 o menos: ya le toca). */
const getDaysAhead = (task, day) => {
  const date = getAgendaDate(task);
  return date ? differenceInCalendarDays(date, day) : 0;
};

/** Pendientes sin fecha: se harán, pero no se sabe cuándo. Primero las prioritarias y las más nuevas. */
export const getBacklogTasks = (tasks) => (Array.isArray(tasks) ? tasks : [])
  .filter((task) => isActive(task) && !isEventTask(task) && !getAnchorDate(task))
  .sort((a, b) => Number(b.prioridad === 'ALTA') - Number(a.prioridad === 'ALTA')
    || new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

/** Lista de hoy: eventos, lo que venció antes y lo que toca hoy. Lo que no tiene fecha va al backlog. */
export const getTasksForToday = (tasks, now = getNormalizedToday()) => {
  const deHoy = (Array.isArray(tasks) ? tasks : [])
    .filter((task) => isActive(task) && !task.previsto && getAgendaDate(task) && getDaysAhead(task, now) <= 0)
    .sort(byAgendaDate);
  const alDia = deHoy.filter((task) => !isTaskOverdue(task, now));
  return {
    eventos: alDia.filter((task) => isEventTask(task) && isEventOnDay(task, now)).sort(byEventStart),
    retrasadas: deHoy.filter((task) => isTaskOverdue(task, now)),
    pendientes: alDia.filter((task) => !isEventTask(task)),
  };
};

/** Semana de lunes a domingo, como en Rutinas. */
const WEEK_OPTS = { weekStartsOn: 1 };

/**
 * Tramos de «Luego»: cada uno llega hasta su último día y empieza donde termina el anterior,
 * así ninguno se pisa con otro. Los que ya quedaron cubiertos salen vacíos y no se muestran.
 */
const UPCOMING_GROUPS = [
  { key: 'siguiente', lastDay: (day) => addDays(day, 1) },
  { key: 'semana', lastDay: (day) => endOfWeek(day, WEEK_OPTS) },
  { key: 'semanaProxima', lastDay: (day) => endOfWeek(addDays(day, 7), WEEK_OPTS) },
  { key: 'mes', lastDay: (day) => endOfMonth(day) },
  { key: 'mesProximo', lastDay: (day) => endOfMonth(addMonths(day, 1)) },
  { key: 'despues' },
];

const getUpcomingMaxDays = (day) => UPCOMING_GROUPS.map(({ lastDay }) => (
  lastDay ? differenceInCalendarDays(lastDay(day), day) : Infinity
));

/** Todos los tramos de «Luego» vistos desde `day`, con o sin tareas: [{ key, desde, hasta }]. El último no tiene `hasta`. */
export const getUpcomingRanges = (day) => {
  const maxDays = getUpcomingMaxDays(day);
  return UPCOMING_GROUPS
    .map(({ key }, index) => ({
      key,
      desde: addDays(getStartOfToday(day), Math.max(0, ...maxDays.slice(0, index)) + 1),
      hasta: Number.isFinite(maxDays[index]) ? addDays(getStartOfToday(day), maxDays[index]) : null,
    }))
    .filter(({ desde, hasta }) => !hasta || hasta >= desde);
};

/** Tareas pendientes y eventos posteriores a `day`, en grupos no vacíos y en orden: [{ key, tareas, desde, hasta }]. */
export const getUpcomingGroups = (tasks, day) => {
  const proximas = (Array.isArray(tasks) ? tasks : [])
    .filter((task) => isActive(task) && getDaysAhead(task, day) > 0)
    .sort(byAgendaDate);
  const maxDays = getUpcomingMaxDays(day);
  const groupOf = (task) => UPCOMING_GROUPS[maxDays.findIndex((max) => getDaysAhead(task, day) <= max)].key;
  return getUpcomingRanges(day)
    .map(({ key, desde, hasta }) => ({
      key, tareas: proximas.filter((task) => groupOf(task) === key), desde, hasta,
    }))
    .filter(({ tareas }) => tareas.length > 0);
};

export {
  areSameTaskCalendarDay,
  areSameTaskInstant,
  formatTaskCardSchedule,
  formatTaskDay,
  formatTaskWeekday,
  getTaskCardEndDate,
  getTaskCardScheduleEnd,
  isSameDayAsToday,
  shouldShowEndDateOnCard,
} from './taskCardDateRules.js';


