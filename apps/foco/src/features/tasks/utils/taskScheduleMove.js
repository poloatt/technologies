import {
  addDays,
  addMinutes,
  differenceInCalendarDays,
  differenceInMinutes,
  isSameDay,
  nextMonday,
  startOfDay,
} from 'date-fns';
import { getAnchorDate } from '@shared/utils/agendaRules.js';
import { toDateOrNull } from '@shared/utils/tareaFormDateUtils.js';
import { appendScheduleToNotes, parseScheduleFromNotes, stripScheduleFromNotes } from '@shared/utils/googleTasksScheduleNotes.js';

const MIN_DURATION = 5;
const HALF_DAY = 12 * 60;

/**
 * Fecha límite que corresponde tras mover el inicio. Si era del mismo día que el inicio se mueve
 * con él (en Google Tasks es la única fecha que existe); si no, solo se corre cuando quedaría antes.
 */
export function followDeadline({ deadline, prevStart, nextStart }) {
  const due = toDateOrNull(deadline);
  if (!due || !nextStart) return due;
  const moved = prevStart && isSameDay(due, prevStart)
    ? addDays(due, differenceInCalendarDays(nextStart, prevStart))
    : due;
  return moved < nextStart ? new Date(nextStart) : moved;
}

/** Minutos hasta una hora de fin; una hora anterior al inicio es del día siguiente si es cercana. */
export function durationToEnd(start, end) {
  const minutes = differenceInMinutes(end, start);
  if (minutes >= MIN_DURATION) return minutes;
  const overnight = minutes + 24 * 60;
  return minutes < 0 && overnight <= HALF_DAY ? overnight : MIN_DURATION;
}

/** Días a los que se suele mover una tarea. */
export function getQuickDays(now = new Date()) {
  const today = startOfDay(now);
  const tomorrow = addDays(today, 1);
  const monday = nextMonday(today);
  return [
    { key: 'hoy', label: 'Hoy', date: today },
    { key: 'manana', label: 'Mañana', date: tomorrow },
    { key: 'lunes', label: 'Próx. lunes', date: isSameDay(monday, tomorrow) ? addDays(monday, 7) : monday },
  ];
}

/** Cambios para enviar una tarea al backlog: queda sin fechas, tampoco en las notas que lee Google. */
export function moveTaskToBacklog(tarea) {
  return {
    fechaInicio: null,
    fechaFin: null,
    fechaVencimiento: null,
    ...(parseScheduleFromNotes(tarea.descripcion)
      ? { descripcion: stripScheduleFromNotes(tarea.descripcion) }
      : null),
  };
}

/**
 * Cambios para llevar una tarea a otro día. Inicio, fin y límite conservan sus horas; el inicio y
 * el límite quedan en ese día (la lista usa uno y el calendario el otro) y el fin sigue al inicio.
 */
export function moveTaskToDay(tarea, day) {
  const anchor = getAnchorDate(tarea);
  if (!anchor) {
    const date = addMinutes(startOfDay(day), HALF_DAY).toISOString();
    return { fechaInicio: date, fechaVencimiento: date };
  }
  const toDay = (date) => addDays(date, differenceInCalendarDays(day, date));
  const start = toDateOrNull(tarea.fechaInicio);
  const end = toDateOrNull(tarea.fechaFin);
  const due = toDateOrNull(tarea.fechaVencimiento);
  const changes = {};
  if (start) changes.fechaInicio = toDay(start).toISOString();
  if (end) {
    changes.fechaFin = addDays(end, differenceInCalendarDays(day, start || end)).toISOString();
  }
  if (due) {
    const sameEnd = end && isSameDay(due, end);
    const moved = sameEnd ? addDays(due, differenceInCalendarDays(day, start || end)) : toDay(due);
    changes.fechaVencimiento = (start && moved < toDay(start) ? toDay(start) : moved).toISOString();
  }
  // Google lee el horario de las notas: si quedara el viejo, al sincronizar volvería la fecha anterior
  const notes = parseScheduleFromNotes(tarea.descripcion);
  if (notes) {
    const from = toDay(notes.fechaInicio);
    const to = notes.fechaFin
      ? addDays(notes.fechaFin, differenceInCalendarDays(day, notes.fechaInicio))
      : addMinutes(from, 30);
    changes.descripcion = appendScheduleToNotes(tarea.descripcion, from, to);
  }
  return changes;
}
