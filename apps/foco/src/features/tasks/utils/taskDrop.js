/** Qué pasa al soltar una tarea o un evento en otra sección: día y hora que le tocan. */
import {
  addDays, addMinutes, differenceInCalendarDays, format, isSameDay, isWeekend, startOfDay,
} from 'date-fns';
import {
  getAgendaDate, getEventSpan, isEventTask, isGoogleCalendarEvent, isTaskArchived,
} from '@shared/utils/agendaRules.js';
import { getTaskTimedBlock } from '@shared/utils/taskCardDateRules.js';
import { isPlannedTurn } from '@shared/utils/recurringTurns.js';
import { moveTaskToBacklog, moveTaskToDay } from './taskScheduleMove.js';
import { appendScheduleToNotes, parseScheduleFromNotes, stripScheduleFromNotes } from '@shared/utils/googleTasksScheduleNotes.js';

export const BACKLOG_TARGET = 'backlog';
const SLOT_MS = 30 * 60000;

/** Lo ya hecho y los turnos previstos no se arrastran. Un evento de Google sí: al soltarlo se explica por qué no se mueve. */
export const canDragTask = (tarea) => Boolean(tarea?._id) && !isTaskArchived(tarea) && !isPlannedTurn(tarea);

/** Día de un tramo en el que cae lo que se suelta: el primero hábil o, si no hay, el primero. */
export function getDropDay({ desde, hasta }) {
  const last = hasta || addDays(desde, 6);
  for (let day = startOfDay(desde); day <= last; day = addDays(day, 1)) {
    if (!isWeekend(day)) return day;
  }
  return startOfDay(desde);
}

/**
 * Inicio con hora elegida, o null si solo tiene día. Las 9:00 en UTC-3 son `T12:00Z`, igual que
 * «sin hora»: ahí deciden la marca de horario y las notas.
 */
function getTimedStart(tarea) {
  if (!isEventTask(tarea)) {
    const marked = tarea.googleTasksSync?.hasTimedSchedule && tarea.fechaInicio
      ? new Date(tarea.fechaInicio)
      : parseScheduleFromNotes(tarea.descripcion)?.fechaInicio;
    return marked || getTaskTimedBlock(tarea)?.start || null;
  }
  const span = getEventSpan(tarea);
  return span?.exact && !span.allDay ? span.start : null;
}

/** Sin hora: Google Tasks solo guarda el día, y la hora vieja no debe quedar en las notas. */
function withoutTime(tarea, day) {
  const date = addMinutes(startOfDay(day), 12 * 60).toISOString();
  return {
    fechaInicio: date,
    fechaFin: null,
    fechaVencimiento: date,
    ...(parseScheduleFromNotes(tarea.descripcion) ? { descripcion: stripScheduleFromNotes(tarea.descripcion) } : null),
    ...(tarea.googleTasksSync ? { googleTasksSync: { ...tarea.googleTasksSync, hasTimedSchedule: false } } : null),
  };
}

function eventFrom(tarea, start) {
  const { start: prevStart, end: prevEnd } = getEventSpan(tarea);
  const end = new Date(start.getTime() + (prevEnd - prevStart));
  return {
    fechaInicio: start.toISOString(),
    fechaFin: end.toISOString(),
    ...(tarea.fechaVencimiento ? { fechaVencimiento: end.toISOString() } : null),
    ...(parseScheduleFromNotes(tarea.descripcion)
      ? { descripcion: appendScheduleToNotes(tarea.descripcion, start, end) }
      : null),
  };
}

/**
 * Cambios al soltar `tarea` en `target` ({ key, desde, hasta }; el backlog no lleva días).
 * La hora se conserva, salvo que hoy ya haya pasado: una tarea queda sin hora y un evento pasa a
 * la próxima media hora. Lo que no tenía hora sigue sin ella: no se inventa ninguna.
 * Devuelve { changes, day, schedule, note } (`schedule`: la hora, si tiene), { error } si no se puede, o null si ya está ahí.
 */
export function planTaskDrop(tarea, target, now = new Date()) {
  if (isGoogleCalendarEvent(tarea)) return { error: 'Es de Google Calendar: muévelo desde allí' };
  const current = getAgendaDate(tarea);
  if (target.key === BACKLOG_TARGET) {
    if (isEventTask(tarea)) return { error: 'Un evento necesita fecha' };
    return current ? { changes: moveTaskToBacklog(tarea), day: null, schedule: 'Sin fecha' } : null;
  }

  const { desde, hasta } = target;
  if (current && differenceInCalendarDays(current, desde) >= 0
    && (!hasta || differenceInCalendarDays(current, hasta) <= 0)) return null;

  const day = getDropDay(target);
  let changes = moveTaskToDay(tarea, day);
  let note = null;
  const prevStart = getTimedStart(tarea);
  const start = prevStart && addDays(prevStart, differenceInCalendarDays(day, prevStart));
  if (start && isSameDay(day, now) && start < now) {
    if (isEventTask(tarea)) {
      const next = new Date(Math.ceil((now.getTime() + 1) / SLOT_MS) * SLOT_MS);
      if (!isSameDay(next, now)) return { error: 'Hoy ya no queda horario' };
      changes = eventFrom(tarea, next);
      note = 'su hora ya pasó';
    } else {
      changes = withoutTime(tarea, day);
      note = 'sin hora: la suya ya pasó';
    }
  }
  const newStart = getTimedStart({ ...tarea, ...changes });
  return { changes, day, note, schedule: newStart ? format(newStart, 'HH:mm') : '' };
}
