import {
  getDefaultListRange,
  filterDocsForListView,
} from '../tareasAgendaUtils.js';
import { isInAhora, isInLuego } from '../agendaListRules.js';

describe('getDefaultListRange', () => {
  test('returns bounded window around today', () => {
    const { from, to } = getDefaultListRange();
    const days = (to - from) / (24 * 60 * 60 * 1000);
    expect(days).toBeGreaterThan(90);
    expect(days).toBeLessThan(150);
  });
});

describe('filterDocsForListView', () => {
  test('las canceladas solo salen si se piden, y nunca las borradas en Google', () => {
    const docs = [
      { _id: '1', estado: 'CANCELADA' },
      { _id: '2', estado: 'CANCELADA', googleTasksSync: { syncStatus: 'unlinked' } },
    ];
    expect(filterDocsForListView(docs, { includeCompleted: true })).toEqual([]);
    expect(filterDocsForListView(docs, { includeCancelled: true }).map((t) => t._id)).toEqual(['1']);
  });

  test('filters by view using agenda rules', () => {
    const now = new Date();
    const tomorrow = new Date(now);
    tomorrow.setDate(now.getDate() + 2);
    tomorrow.setHours(12, 0, 0, 0);

    const mockDocs = [
      { _id: '1', titulo: 'Hoy', fechaVencimiento: now, estado: 'PENDIENTE' },
      { _id: '2', titulo: 'Futuro', fechaVencimiento: tomorrow, estado: 'PENDIENTE' },
    ];

    const ahora = filterDocsForListView(mockDocs, { view: 'ahora', includeCompleted: true }, now);
    const luego = filterDocsForListView(mockDocs, { view: 'luego', includeCompleted: true }, now);

    expect(ahora.some((t) => t.titulo === 'Hoy')).toBe(true);
    expect(luego.some((t) => t.titulo === 'Futuro')).toBe(true);
    expect(isInAhora(mockDocs[0])).toBe(true);
    expect(isInLuego(mockDocs[1])).toBe(true);
  });

  test('excludes completed tasks when includeCompleted is false', () => {
    const now = new Date();
    const docs = [
      { _id: '1', titulo: 'Done', fechaVencimiento: now, estado: 'COMPLETADA', completada: true },
      { _id: '2', titulo: 'Open', fechaVencimiento: now, estado: 'PENDIENTE' },
    ];
    const filtered = filterDocsForListView(docs, { view: 'ahora' }, now);
    expect(filtered).toHaveLength(1);
    expect(filtered[0].titulo).toBe('Open');
  });

  test('keeps a recent completed recurring occurrence and hides an old one', () => {
    const now = new Date();
    const recent = new Date(now);
    recent.setDate(now.getDate() - 3);
    const docs = [
      {
        _id: '1',
        titulo: 'Pastas hecha',
        serieId: 'serie-1',
        fechaVencimiento: recent,
        estado: 'COMPLETADA',
        completada: true,
      },
      {
        _id: '2',
        titulo: 'Antigua',
        serieId: 'serie-old',
        fechaVencimiento: new Date('2019-06-01T12:00:00.000Z'),
        estado: 'COMPLETADA',
        completada: true,
      },
      { _id: '3', titulo: 'Open', fechaVencimiento: now, estado: 'PENDIENTE' },
    ];
    const filtered = filterDocsForListView(docs, { view: 'ahora' }, now);
    expect(filtered.map((t) => t.titulo).sort()).toEqual(['Open', 'Pastas hecha']);
  });

  test('excludes completed via googleTasksSync.completed only', () => {
    const now = new Date();
    const docs = [
      {
        _id: '1',
        titulo: 'Google done',
        fechaVencimiento: now,
        estado: 'PENDIENTE',
        completada: false,
        googleTasksSync: { completed: '2026-05-01T10:00:00.000Z' },
      },
      { _id: '2', titulo: 'Open', fechaVencimiento: now, estado: 'PENDIENTE' },
    ];
    const filtered = filterDocsForListView(docs, { view: 'ahora' }, now);
    expect(filtered).toHaveLength(1);
    expect(filtered[0].titulo).toBe('Open');
  });

  test('always excludes CANCELADA from list views', () => {
    const now = new Date();
    const docs = [
      { _id: '1', titulo: 'Cancelled', fechaVencimiento: now, estado: 'CANCELADA', completada: false },
      { _id: '2', titulo: 'Open', fechaVencimiento: now, estado: 'PENDIENTE' },
    ];
    const filtered = filterDocsForListView(docs, { view: 'ahora', includeCompleted: true }, now);
    expect(filtered).toHaveLength(1);
    expect(filtered[0].titulo).toBe('Open');
  });
});
