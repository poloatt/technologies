/** Eventos de Google Calendar en la lista de Tareas. */
import {
  formatTaskRowSchedule, getTasksForDay, getTasksForToday, getUpcomingGroups, isTaskOverdue,
} from '@shared/utils/agendaRules.js';
import { taskToCalendarEvent } from '@foco/features/agenda/utils/agendaCalendarUtils.js';

const evento = (_id, inicio, fin, allDay = false) => ({
  _id,
  tipo: 'EVENTO',
  estado: 'PENDIENTE',
  fechaInicio: inicio,
  fechaFin: fin,
  fechaVencimiento: fin,
  googleCalendarSync: { googleEventId: _id, allDay },
});
const at = (d, h, m = 0) => new Date(2026, 11, d, h, m).toISOString();
/** Como los guarda el import: mediodía UTC → último instante UTC del día final. */
const todoElDia = (_id, d, hasta = d) => evento(
  _id, `2026-12-${d}T12:00:00.000Z`, `2026-12-${hasta}T23:59:59.999Z`, true,
);

const eventos = [
  evento('tarde', at(29, 15), at(29, 16)),
  evento('nueve', at(29, 9), at(29, 10)),
  evento('medianoche', at(28, 22), at(29, 0)),
  todoElDia('feriado', 29),
  todoElDia('viaje', 28, 30),
  evento('ayer', at(28, 10), at(28, 11)),
  evento('manana', at(30, 9), at(30, 10)),
  evento('semana', '2026-12-31T00:00:00.000Z', '2027-01-04T00:00:00.000Z'),
];
const hoy = new Date(2026, 11, 29, 14);
const ids = (list) => list.map((t) => t._id);

test('hoy muestra sus eventos: los de todo el día primero y el resto por hora', () => {
  const lista = getTasksForToday(eventos, hoy);
  expect(ids(lista.eventos)).toEqual(['viaje', 'feriado', 'nueve', 'tarde']);
  expect(lista.retrasadas).toEqual([]);
  expect(lista.pendientes).toEqual([]);
  expect(ids(getTasksForDay(eventos, hoy).eventos)).toEqual(ids(lista.eventos));
});

test('un evento pasado no se atrasa, pero sigue en su día', () => {
  expect(eventos.some((e) => isTaskOverdue(e, new Date(2027, 5, 1)))).toBe(false);
  expect(ids(getTasksForDay(eventos, new Date(2026, 11, 28)).eventos)).toEqual(['viaje', 'ayer', 'medianoche']);
});

test('luego los agrupa por el día en que empiezan', () => {
  const grupos = getUpcomingGroups(eventos, hoy);
  expect(grupos.flatMap((g) => ids(g.tareas))).toEqual(['manana', 'semana']);
  expect(ids(grupos[0].tareas)).toContain('manana');
});

test('horario de la fila', () => {
  const horario = (e) => formatTaskRowSchedule(e, hoy);
  expect(horario(eventos[0])).toBe('15:00 – 16:00');
  expect(horario(eventos[1])).toBe('09:00 – 10:00');
  expect(horario(eventos[2])).toBe('28 Dic · 22:00 – 00:00');
  expect(horario(eventos[3])).toBe('Todo el día');
  expect(horario(eventos[4])).toBe('28 Dic – 30 Dic');
  expect(horario(eventos[6])).toBe('30 Dic · 09:00 – 10:00');
});

const propio = (inicio, fin) => ({ _id: 'propio', tipo: 'EVENTO', estado: 'PENDIENTE', fechaInicio: inicio, fechaFin: fin });

test('la agenda dibuja cada evento a su hora, sea la que sea', () => {
  for (const crear of [(a, b) => evento('g', a, b), propio]) {
    for (let h = 0; h < 23; h += 1) {
      const { start, end, allDay } = taskToCalendarEvent(crear(at(29, h), at(29, h + 1)));
      expect([allDay, start.toISOString(), end.toISOString()]).toEqual([false, at(29, h), at(29, h + 1)]);
    }
  }
});

test('un evento propio muestra sus horas en la lista', () => {
  const horario = (a, b) => formatTaskRowSchedule(propio(a, b), hoy);
  expect(horario(at(29, 9), at(29, 10))).toBe('09:00 – 10:00');
  expect(horario(at(29, 20), at(29, 21))).toBe('20:00 – 21:00');
  expect(horario(at(29, 0), new Date(2026, 11, 29, 23, 59, 59, 999).toISOString())).toBe('Todo el día');
});
