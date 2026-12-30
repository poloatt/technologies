import { format, isSameDay } from 'date-fns';
import { es } from 'date-fns/locale';
import { isDateOnlyDueInstant, isDateOnlyDueRaw, parseTaskDate } from './taskDateUtils.js';
import { getNormalizedToday } from './dateUtils.js';

/** Compara una fecha de tarea con el día de calendario de prefs. */
export function isSameDayAsToday(date, now = getNormalizedToday()) {
  const parsed = date instanceof Date ? date : parseTaskDate(date);
  if (!parsed || Number.isNaN(parsed.getTime())) return false;
  return isSameDay(parsed, now);
}

function getTaskStart(task) {
  return parseTaskDate(task?.fechaInicio || task?.inicio || task?.start);
}

function getTaskDue(task) {
  const due = parseTaskDate(
    task?.fechaVencimiento || task?.vencimiento || task?.dueDate || task?.fecha,
  );
  if (due) return due;
  if (String(task?.tipo || '').toUpperCase() === 'EVENTO') {
    return parseTaskDate(task?.fechaFin);
  }
  return null;
}

function getRawField(task, fieldNames) {
  for (const field of fieldNames) {
    if (task?.[field] != null && task[field] !== '') return task[field];
  }
  return null;
}

/**
 * Fecha fin / límite para tarjetas y filas colapsadas.
 * TAREA → fechaVencimiento; EVENTO → fechaVencimiento o fechaFin (via getTaskDue).
 */
export function getTaskCardEndDate(task) {
  return getTaskDue(task);
}

/** Fin del bloque horario en tarjeta: fechaFin si existe, si no el due. */
export function getTaskCardScheduleEnd(task) {
  const fin = parseTaskDate(task?.fechaFin);
  if (fin) return fin;
  return getTaskDue(task);
}

/** Ocultar fecha fin/límite en tarjetas cuando cae en el día de hoy. */
export function shouldShowEndDateOnCard(date, now = getNormalizedToday()) {
  const parsed = date instanceof Date ? date : parseTaskDate(date);
  if (!parsed || Number.isNaN(parsed.getTime())) return false;
  return !isSameDayAsToday(parsed, now);
}

export function areSameTaskInstant(a, b) {
  if (!a || !b) return false;
  return a.getTime() === b.getTime();
}

export function areSameTaskCalendarDay(a, b) {
  if (!a || !b) return false;
  return isSameDay(a, b);
}

function taskShowsTime(raw, parsed) {
  if (!parsed) return false;
  if (isDateOnlyDueRaw(raw) || isDateOnlyDueInstant(raw, parsed)) return false;
  if (parsed.getHours() === 12 && parsed.getMinutes() === 0) return false;
  // Con segundos es la hora en que se importó de Google, que no envía ninguna: nadie la eligió
  return parsed.getSeconds() === 0;
}

/** Hora de una tarea: { start, end }, sin `end` si no tiene. Null si no tiene hora o dura varios días. */
export function getTaskTimedBlock(task) {
  const startFields = ['fechaInicio', 'inicio', 'start'];
  const endFields = ['fechaFin', 'fechaVencimiento', 'vencimiento', 'dueDate', 'fecha'];
  const start = getTaskStart(task);
  const end = getTaskCardScheduleEnd(task);
  if (!start) return end && taskShowsTime(getRawField(task, endFields), end) ? { start: end } : null;
  if (!taskShowsTime(getRawField(task, startFields), start) || (end && !isSameDay(start, end))) return null;
  return end > start && taskShowsTime(getRawField(task, endFields), end) ? { start, end } : { start };
}

function capitalizeFirst(value) {
  if (!value) return value;
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/** Fecha corta de tareas: «28 Dic». */
export function formatTaskDay(date) {
  if (!date) return '';
  return `${format(date, 'dd')} ${capitalizeFirst(format(date, 'MMM', { locale: es }))}`;
}

/** Fecha con su día de la semana: «Mié 6» o, con el mes, «Lun 8 Mar». */
export function formatTaskWeekday(date, { withMonth = false } = {}) {
  if (!date) return '';
  const day = `${capitalizeFirst(format(date, 'EEE', { locale: es }))} ${date.getDate()}`;
  return withMonth ? `${day} ${capitalizeFirst(format(date, 'MMM', { locale: es }))}` : day;
}

function formatCardTime(date) {
  return format(date, 'HH:mm', { locale: es });
}

function formatSingleMoment(date, raw, { showDate = true, formatDay = formatTaskDay } = {}) {
  const hasTime = taskShowsTime(raw, date);
  if (!showDate && hasTime) return formatCardTime(date);
  const datePart = showDate ? formatDay(date) : '';
  if (hasTime) {
    return datePart ? `${datePart} · ${formatCardTime(date)}` : formatCardTime(date);
  }
  return datePart || formatDay(date);
}

/**
 * Etiqueta de fecha/hora para filas colapsadas de tareas (TareasTable, ObjetivosGrid, etc.).
 *
 * - Mismo instante inicio/fin → una sola vez
 * - Mismo día, horas distintas → "21 Jun · 14:30 – 15:36"
 * - Días distintos → inicio – fin
 * - Respeta shouldShowEndDateOnCard (oculta fecha fin si es hoy)
 */
export function formatTaskCardSchedule(
  task,
  { now = getNormalizedToday(), formatDay = formatTaskDay } = {},
) {
  const start = getTaskStart(task);
  const end = getTaskCardScheduleEnd(task);
  const startRaw = getRawField(task, ['fechaInicio', 'inicio', 'start']);
  const endRaw = getRawField(task, ['fechaFin', 'fechaVencimiento', 'vencimiento', 'dueDate', 'fecha']);

  if (!start && !end) return '---';

  const endVisible = end && shouldShowEndDateOnCard(end, now);

  if (!start && end) {
    if (!endVisible) return '';
    return formatSingleMoment(end, endRaw, { formatDay });
  }

  if (start && (!end || !endVisible)) {
    if (end && !endVisible && areSameTaskCalendarDay(start, end)) {
      const startHasTime = taskShowsTime(startRaw, start);
      const endHasTime = taskShowsTime(endRaw, end);
      if (startHasTime && endHasTime && !areSameTaskInstant(start, end)) {
        return `${formatCardTime(start)} – ${formatCardTime(end)}`;
      }
      if (areSameTaskInstant(start, end)) {
        if (startHasTime) return formatCardTime(start);
        return '';
      }
    }
    if (!endVisible && isSameDayAsToday(start, now)) {
      if (taskShowsTime(startRaw, start)) {
        return formatCardTime(start);
      }
      return '';
    }
    return formatSingleMoment(start, startRaw, { formatDay });
  }

  if (areSameTaskInstant(start, end)) {
    return formatSingleMoment(start, startRaw, { formatDay });
  }

  if (areSameTaskCalendarDay(start, end)) {
    const startHasTime = taskShowsTime(startRaw, start);
    const endHasTime = taskShowsTime(endRaw, end);
    const datePart = formatDay(start);
    if (startHasTime || endHasTime) {
      const times = startHasTime && endHasTime
        ? `${formatCardTime(start)} – ${formatCardTime(end)}`
        : (startHasTime ? formatCardTime(start) : formatCardTime(end));
      return `${datePart} · ${times}`;
    }
    return datePart;
  }

  const startLabel = formatSingleMoment(start, startRaw, { formatDay });
  const endLabel = formatSingleMoment(end, endRaw, { formatDay });
  return `${startLabel} – ${endLabel}`;
}
