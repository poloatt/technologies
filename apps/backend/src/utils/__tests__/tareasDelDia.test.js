/** Tareas de cada día y fecha en que se completaron. */
import { formatTaskCompletion, formatTaskDelay, getTaskCompletionDate, getTasksForDay, isTaskOverdue } from '@shared/utils/agendaRules.js';
import { resolveCompletionDate } from '../taskCompletionDate.js';

const at = (d, h = 12) => new Date(2026, 11, d, h).toISOString();
const ids = ({ eventos, pendientes, completadas }) => [eventos, pendientes, completadas].map((ts) => ts.map((t) => t._id));

const tareas = [
  { _id: 'p28', estado: 'PENDIENTE', fechaInicio: at(20), fechaVencimiento: at(28) },
  { _id: 'p30', estado: 'PENDIENTE', fechaVencimiento: at(30) },
  { _id: 'tarde', estado: 'COMPLETADA', completada: true, fechaVencimiento: at(25), completadaEn: at(28, 21) },
  { _id: 'google', estado: 'COMPLETADA', completada: true, fechaVencimiento: at(30), googleTasksSync: { completed: at(28) } },
  { _id: 'antigua', estado: 'COMPLETADA', completada: true, fechaVencimiento: at(28) },
  { _id: 'cancelada', estado: 'CANCELADA', fechaVencimiento: at(28) },
  { _id: 'viaje', tipo: 'EVENTO', estado: 'PENDIENTE', fechaInicio: at(27), fechaFin: at(29) },
];

test('cada día muestra sus eventos, sus pendientes y lo que se completó ese día', () => {
  expect(ids(getTasksForDay(tareas, new Date(2026, 11, 28)))).toEqual([['viaje'], ['p28'], ['tarde', 'antigua', 'google']]);
  expect(ids(getTasksForDay(tareas, new Date(2026, 11, 25)))).toEqual([[], [], []]);
  expect(ids(getTasksForDay(tareas, new Date(2026, 11, 30)))).toEqual([[], ['p30'], []]);
});

test('una pendiente no tiene fecha de completado', () => {
  expect(getTaskCompletionDate(tareas[0])).toBeNull();
});

test('la fecha de completado se pone al completar y se quita al reabrir', () => {
  const now = new Date(2026, 11, 29);
  const pendiente = { completada: false, estado: 'PENDIENTE' };
  const hecha = { completada: true, estado: 'COMPLETADA' };
  expect(resolveCompletionDate({ before: pendiente, after: hecha, now })).toBe(now);
  expect(resolveCompletionDate({ before: pendiente, after: hecha, googleCompleted: at(28), now })).toEqual(new Date(at(28)));
  expect(resolveCompletionDate({ before: hecha, after: pendiente, now })).toBeNull();
  expect(resolveCompletionDate({ before: hecha, after: hecha, now })).toBeUndefined();
});

test('la fecha de una completada suma la de creación solo si se creó un día antes', () => {
  const year = new Date().getFullYear();
  const hecha = (creada, fin) => ({
    estado: 'COMPLETADA',
    createdAt: creada && new Date(year, 5, creada, 9),
    fechaInicio: new Date(year, 5, 26, 9),
    completadaEn: fin && new Date(year, 5, fin, 21),
  });
  expect(formatTaskCompletion(hecha(28, 28))).toBe('28 Jun');
  expect(formatTaskCompletion(hecha(25, 28))).toBe('25 Jun → 28 Jun');
  // Importada de Google después de completarse
  expect(formatTaskCompletion(hecha(29, 28))).toBe('28 Jun');
  expect(formatTaskCompletion(hecha(null, 28))).toBe('28 Jun');
  // Sin fecha de completado: cuenta el día para el que estaba prevista
  expect(formatTaskCompletion(hecha(26))).toBe('26 Jun');
  expect(formatTaskCompletion({ ...hecha(25), completadaEn: new Date(year + 1, 0, 2) })).toMatch(/^25 Jun → 02 Ene \d\d$/);
});

test('solo es retrasada una pendiente que venció antes de hoy', () => {
  const hoy = new Date(2026, 11, 28, 15);
  const retrasada = (t) => isTaskOverdue(t, hoy);
  expect(retrasada({ fechaVencimiento: at(27, 23) })).toBe(true);
  expect(retrasada({ fechaVencimiento: at(28, 9) })).toBe(false);
  expect(retrasada({ fechaVencimiento: at(29, 0) })).toBe(false);
  expect(retrasada({})).toBe(false);
  expect(retrasada({ estado: 'COMPLETADA', fechaVencimiento: at(20) })).toBe(false);
});

test('el atraso cuenta días de calendario', () => {
  const atraso = (t) => formatTaskDelay(t, new Date(2026, 11, 29, 8));
  expect(atraso({ fechaVencimiento: at(28, 23) })).toBe('1 día');
  expect(atraso({ fechaInicio: at(20), fechaVencimiento: at(25) })).toBe('4 días');
  expect(atraso({ fechaVencimiento: at(29, 7) })).toBe('');
  expect(atraso({ estado: 'COMPLETADA', fechaVencimiento: at(25) })).toBe('');
});

test('una cancelada queda en el día en que se canceló, o en el previsto si no se sabe', () => {
  const canceladas = [
    { _id: 'vieja', estado: 'CANCELADA', fechaVencimiento: at(28) },
    { _id: 'hoy', estado: 'CANCELADA', fechaVencimiento: at(20), canceladaEn: at(28, 21) },
    { _id: 'borradaEnGoogle', estado: 'CANCELADA', fechaVencimiento: at(28), googleTasksSync: { syncStatus: 'unlinked' } },
  ];
  const dia = getTasksForDay(canceladas, new Date(2026, 11, 28));
  expect(dia.canceladas.map((t) => t._id)).toEqual(['hoy', 'vieja']);
  expect(ids(dia)).toEqual([[], [], []]);
  expect(getTasksForDay(canceladas, new Date(2026, 11, 20)).canceladas).toEqual([]);
});
