/** «Hoy» y «Luego»: lo que toca un día y lo que viene después, visto desde ese día. */
import { getTasksForToday, getUpcomingGroups } from '@shared/utils/agendaRules.js';

const at = (month, d, h = 12) => new Date(2026, month - 1, d, h).toISOString();
const grupos = (tasks, day) => getUpcomingGroups(tasks, day)
  .map(({ key, tareas }) => [key, tareas.map((t) => t._id)]);

const tareas = [
  { _id: 'mes', fechaVencimiento: at(12, 28) },
  { _id: 'noche', fechaVencimiento: at(12, 2, 23) },
  { _id: 'manana', fechaVencimiento: at(12, 2, 0) },
  { _id: 'semana', fechaVencimiento: at(12, 8) },
  { _id: 'inicio', fechaInicio: at(12, 9) },
  { _id: 'lejos', fechaVencimiento: at(1, 20).replace('2026', '2027') },
  { _id: 'hoy', fechaVencimiento: at(12, 1, 23) },
  { _id: 'vencida', fechaVencimiento: at(11, 28) },
  { _id: 'sinFecha' },
  { _id: 'viaje', tipo: 'EVENTO', fechaInicio: at(11, 30), fechaFin: at(12, 4) },
  { _id: 'hecha', estado: 'COMPLETADA', fechaVencimiento: at(12, 3) },
  { _id: 'cancelada', estado: 'CANCELADA', fechaVencimiento: at(12, 3) },
  { _id: 'desvinculada', fechaVencimiento: at(12, 3), googleTasksSync: { syncStatus: 'unlinked' } },
];

test('agrupa lo que viene por cercanía, a cualquier hora del día', () => {
  const esperado = [
    ['siguiente', ['manana', 'noche']], ['semana', ['semana']], ['mes', ['inicio', 'mes']], ['despues', ['lejos']],
  ];
  expect(grupos(tareas, new Date(2026, 11, 1))).toEqual(esperado);
  expect(grupos(tareas, new Date(2026, 11, 1, 23, 30))).toEqual(esperado);
});

test('los grupos se cuentan desde el día que se mira', () => {
  expect(grupos(tareas, new Date(2026, 11, 7))).toEqual([
    ['siguiente', ['semana']], ['semana', ['inicio']], ['mes', ['mes']], ['despues', ['lejos']],
  ]);
});

test('hoy separa lo vencido y suma lo que no tiene fecha; nada queda en hoy y en luego', () => {
  const now = new Date(2026, 11, 1, 10);
  const { eventos, retrasadas, pendientes } = getTasksForToday(tareas, now);
  expect(retrasadas.map((t) => t._id)).toEqual(['vencida']);
  expect(pendientes.map((t) => t._id).sort()).toEqual(['hoy', 'sinFecha']);
  expect(eventos.map((t) => t._id)).toEqual(['viaje']);
  const luego = getUpcomingGroups(tareas, now).flatMap((g) => g.tareas);
  expect(luego.filter((t) => eventos.includes(t) || retrasadas.includes(t) || pendientes.includes(t))).toEqual([]);
});
