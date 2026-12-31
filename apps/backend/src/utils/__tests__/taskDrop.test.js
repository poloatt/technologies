/** Soltar tareas y eventos en otra sección: a qué día y hora van. */
import { getUpcomingGroups, getUpcomingRanges } from '@shared/utils/agendaRules.js';
import { canDragTask, getDropDay, planTaskDrop } from '@foco/features/tasks/utils/taskDrop.js';
import { appendScheduleToNotes, parseScheduleFromNotes } from '@shared/utils/googleTasksScheduleNotes.js';

const at = (d, h = 0, m = 0) => new Date(2026, 11, d, h, m);
const iso = (...args) => at(...args).toISOString();
const NOW = at(30, 15, 10); // miércoles
const hoy = { key: 'dia', desde: at(30), hasta: at(30) };
const tramo = (key, day = NOW) => getUpcomingRanges(day).find((r) => r.key === key);
const soltar = (tarea, target) => planTaskDrop(tarea, target, NOW);

const sinFecha = { _id: 'b', titulo: 'x', fechaInicio: null, fechaVencimiento: null };
const conHora = (d, h) => ({ _id: 't', fechaInicio: iso(d, h), fechaFin: iso(d, h, 30), fechaVencimiento: iso(d, h, 30) });
const evento = (d, h, horas = 1) => ({ _id: 'e', tipo: 'EVENTO', fechaInicio: iso(d, h), fechaFin: iso(d, h + horas) });

test('los tramos sin tareas también son destinos, sin los que quedaron cubiertos', () => {
  expect(getUpcomingGroups([], NOW)).toEqual([]);
  expect(getUpcomingRanges(NOW).map((r) => r.key)).toEqual(['siguiente', 'semana', 'semanaProxima', 'mesProximo', 'despues']);
  // Domingo: la semana ya terminó
  expect(getUpcomingRanges(at(6)).map((r) => r.key)).toEqual(['siguiente', 'semanaProxima', 'mes', 'mesProximo', 'despues']);
});

test('cada tramo cae en su primer día hábil; si solo hay fin de semana, en el primero', () => {
  expect(getDropDay(tramo('siguiente'))).toEqual(at(31));
  expect(getDropDay(tramo('semana'))).toEqual(new Date(2027, 0, 1));
  expect(getDropDay(tramo('semanaProxima'))).toEqual(new Date(2027, 0, 4));
  expect(getDropDay(tramo('despues'))).toEqual(new Date(2027, 1, 1));
  // Jueves: «Esta semana» es sábado y domingo
  expect(getDropDay(tramo('semana', at(3)))).toEqual(at(5));
});

test('lo soltado queda en el tramo elegido, visto desde cualquier día', () => {
  for (let d = 1; d <= 31; d += 1) {
    getUpcomingRanges(at(d)).forEach((range) => {
      const { changes } = planTaskDrop(sinFecha, range, at(d, 9));
      expect(getUpcomingGroups([{ ...sinFecha, ...changes }], at(d)).map((g) => g.key)).toEqual([range.key]);
    });
  }
});

test('del backlog a hoy queda sin hora', () => {
  const { changes, schedule } = soltar(sinFecha, hoy);
  expect(changes).toEqual({ fechaInicio: iso(30, 12), fechaVencimiento: iso(30, 12) });
  expect(schedule).toBe('');
});

test('al cambiar de día conserva la hora y la duración', () => {
  const { changes, schedule } = soltar(conHora(30, 10), tramo('siguiente'));
  expect(changes).toEqual({ fechaInicio: iso(31, 10), fechaFin: iso(31, 10, 30), fechaVencimiento: iso(31, 10, 30) });
  expect(schedule).toBe('10:00');
  expect(soltar(conHora(31, 18), hoy).changes.fechaInicio).toBe(iso(30, 18));
});

test('una hora que hoy ya pasó: la tarea queda sin hora, también en las notas que lee Google', () => {
  const tarea = {
    ...conHora(31, 9),
    descripcion: appendScheduleToNotes('DNI', at(31, 9), at(31, 9, 30)),
    googleTasksSync: { enabled: true, googleTaskId: 'g', hasTimedSchedule: true },
  };
  const { changes, note } = soltar(tarea, hoy);
  expect(changes).toEqual({
    fechaInicio: iso(30, 12),
    fechaFin: null,
    fechaVencimiento: iso(30, 12),
    descripcion: 'DNI',
    googleTasksSync: { enabled: true, googleTaskId: 'g', hasTimedSchedule: false },
  });
  expect(note).toMatch('ya pasó');
});

test('un evento cuya hora ya pasó va a la próxima media hora y dura lo mismo', () => {
  expect(soltar(evento(31, 9, 2), hoy).changes).toEqual({ fechaInicio: iso(30, 15, 30), fechaFin: iso(30, 17, 30) });
  expect(planTaskDrop(evento(31, 9), hoy, at(30, 23, 45)).error).toBeTruthy();
  const notas = { ...evento(31, 9), descripcion: appendScheduleToNotes('', at(31, 9), at(31, 10)) };
  expect(parseScheduleFromNotes(soltar(notas, hoy).changes.descripcion).fechaInicio).toEqual(at(30, 15, 30));
});

test('un evento de todo el día sigue siéndolo', () => {
  const { changes, schedule } = soltar({ _id: 'e', tipo: 'EVENTO', fechaInicio: iso(31), fechaFin: iso(31, 23, 59) }, hoy);
  expect(changes).toMatchObject({ fechaInicio: iso(30), fechaFin: iso(30, 23, 59) });
  expect(schedule).toBe('');
});

test('al backlog van las tareas, no los eventos', () => {
  expect(soltar(conHora(30, 9), { key: 'backlog' }).changes).toEqual({ fechaInicio: null, fechaFin: null, fechaVencimiento: null });
  expect(soltar(evento(30, 18), { key: 'backlog' }).error).toBeTruthy();
});

test('soltar donde ya está no cambia nada, y un evento de Google no se mueve', () => {
  expect(soltar(sinFecha, { key: 'backlog' })).toBeNull();
  expect(soltar(conHora(30, 18), hoy)).toBeNull();
  expect(soltar(conHora(31, 9), tramo('siguiente'))).toBeNull();
  expect(soltar({ ...evento(31, 9), googleCalendarSync: { googleEventId: 'g' } }, hoy)).toEqual({ error: expect.any(String) });
});

test('se arrastra lo pendiente', () => {
  expect(canDragTask(sinFecha)).toBe(true);
  expect(canDragTask({ ...sinFecha, estado: 'COMPLETADA' })).toBe(false);
  expect(canDragTask({ ...sinFecha, previsto: true })).toBe(false);
});
