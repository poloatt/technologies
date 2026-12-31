import { getSectionsToGroup } from '@foco/features/tasks/utils/taskSectionFit.js';

const agrupar = (counts, available) => [...getSectionsToGroup(
  Object.entries(counts).map(([key, count]) => ({ key, count })),
  { available, rowHeight: 30, gap: 8 },
)];

test('si todo cabe, no se agrupa nada', () => {
  expect(agrupar({ eventos: 4, pendientes: 10, completadas: 6 }, 600)).toEqual([]);
});

test('si no cabe, se agrupa solo la sección larga', () => {
  expect(agrupar({ eventos: 4, pendientes: 30, completadas: 3 }, 600)).toEqual(['pendientes']);
});

test('agrupa más de una solo si hace falta, y nunca las cortas', () => {
  expect(agrupar({ eventos: 2, pendientes: 30, completadas: 20 }, 600)).toEqual(['pendientes', 'completadas']);
  expect(agrupar({ eventos: 2, pendientes: 30, completadas: 12 }, 600)).toEqual(['pendientes']);
  expect(agrupar({ eventos: 2, pendientes: 3 }, 50)).toEqual([]);
});
