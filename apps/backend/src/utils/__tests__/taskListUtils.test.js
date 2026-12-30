import { dedupeSerieTasksForList } from '../../../../shared/utils/taskListUtils.js';

describe('dedupeSerieTasksForList', () => {
  test('keeps all virtual occurrences for the same serie', () => {
    const tasks = [
      {
        _id: 'virtual:serie1:2026-05-14',
        serieId: 'serie1',
        virtual: true,
        fechaInicio: new Date(2026, 4, 14, 12, 0, 0),
        fechaVencimiento: new Date(2026, 4, 14, 12, 0, 0),
      },
      {
        _id: 'virtual:serie1:2026-05-21',
        serieId: 'serie1',
        virtual: true,
        fechaInicio: new Date(2026, 4, 21, 12, 0, 0),
        fechaVencimiento: new Date(2026, 4, 21, 12, 0, 0),
      },
      {
        _id: 'virtual:serie1:2026-05-28',
        serieId: 'serie1',
        virtual: true,
        fechaInicio: new Date(2026, 4, 28, 12, 0, 0),
        fechaVencimiento: new Date(2026, 4, 28, 12, 0, 0),
      },
    ];

    const result = dedupeSerieTasksForList(tasks);
    expect(result).toHaveLength(3);
  });

  test('keeps Google anchor and drops other materialized rows for the serie', () => {
    const anchor = {
      _id: 'anchor1',
      serieId: 'serie1',
      fechaInicio: new Date(2026, 4, 21, 12, 0, 0),
      googleTasksSync: { googleTaskId: 'gt-1' },
    };
    const duplicate = {
      _id: 'mat2',
      serieId: 'serie1',
      fechaInicio: new Date(2026, 4, 14, 12, 0, 0),
    };

    const result = dedupeSerieTasksForList([anchor, duplicate]);
    expect(result).toHaveLength(1);
    expect(result[0]._id).toBe('anchor1');
  });

  test('mover el turno enlazado a Google no destapa los viejos de la serie', () => {
    const movida = {
      _id: 'movida', serieId: 's', serieOcurrencia: 's|2026-12-28', googleTasksSync: { googleTaskId: 'g' },
      fechaInicio: new Date(2027, 0, 6, 14), fechaVencimiento: new Date(2027, 0, 6, 14),
    };
    const vieja = { _id: 'vieja', serieId: 's', fechaInicio: new Date(2026, 11, 21, 14) };
    expect(dedupeSerieTasksForList([movida, vieja]).map((t) => t._id)).toEqual(['movida']);
  });

  const google = (dia, extra) => ({
    _id: `g${dia}`, serieId: 's', estado: 'PENDIENTE', googleTasksSync: { googleTaskId: `g${dia}` },
    fechaInicio: new Date(2027, 0, dia, 12), ...extra,
  });
  const local = (dia, extra) => ({ ...google(dia), _id: `l${dia}`, googleTasksSync: {}, ...extra });
  const hecha = { estado: 'COMPLETADA', completada: true };
  const ids = (tasks) => dedupeSerieTasksForList(tasks).map((t) => t._id);

  test('un turno hecho en Google no oculta el pendiente ni los siguientes', () => {
    expect(ids([google(4, hecha), local(5), local(6)])).toEqual(['g4', 'l5', 'l6']);
  });

  test('uno atrasado en Google no oculta el de hoy', () => {
    expect(ids([google(4), local(5)])).toEqual(['g4', 'l5']);
  });

  test('cada turno exportado a Google se ve en su día', () => {
    expect(ids([google(4), google(5), google(6)])).toEqual(['g4', 'g5', 'g6']);
  });

  test('lo hecho en Foco sigue visible aunque Google tenga abierto uno posterior', () => {
    expect(ids([local(4, hecha), google(5)])).toEqual(['l4', 'g5']);
  });

  test('el mismo día queda la fila de Google, y una cancelada no la oculta', () => {
    expect(ids([local(5), google(5), google(6, { estado: 'CANCELADA' }), local(6)])).toEqual(['g5', 'g6', 'l6']);
  });
});
