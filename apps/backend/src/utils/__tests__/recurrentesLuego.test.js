/** «Luego»: una fila por recurrente, con su frecuencia, y el turno que sigue de las de Google Tasks. */
import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import {
  formatTaskRowSchedule, formatTaskWeekday, getTasksForToday, getUpcomingGroups, getUpcomingScheduleLines,
} from '@shared/utils/agendaRules.js';
import { collapseRecurring, describeRrule, getRecurrenceKey, getUpcomingItems } from '@shared/utils/recurringTurns.js';
import { normalizeTaskList } from '@shared/utils/taskListUtils.js';
import { Objetivos, Tareas, TareaSeries } from '../../models/index.js';
import { inferLooseRrule } from '../recurrenceUtils.js';
import { getTareasForListRange } from '../tareasAgendaUtils.js';

jest.setTimeout(60000);

const HOY = new Date(2026, 11, 30);

describe('horario de una fila de Luego', () => {
  const en = (d, h, m = 0, s = 0) => new Date(2027, 0, d, h, m, s).toISOString();
  const lineas = (task, extra) => getUpcomingScheduleLines(task, { now: HOY, formatDay: formatTaskWeekday, ...extra });
  const evento = { tipo: 'EVENTO', fechaInicio: en(14, 12, 40), fechaFin: en(14, 14, 25) };
  const tarea = { tipo: 'TAREA', fechaInicio: en(6, 12, 30), fechaFin: en(6, 13), fechaVencimiento: en(6, 13) };

  test('solo la hora de inicio, con la duración', () => {
    expect(lineas(evento)).toEqual(['Jue 14 · 12:40 (1h 45m)']);
    expect(lineas({ ...evento, fechaFin: en(14, 13, 40) })).toEqual(['Jue 14 · 12:40 (1h)']);
    expect(lineas(tarea)).toEqual(['Mié 6 · 12:30 (30m)']);
    // Pasada la medianoche sigue siendo del día en que empieza
    expect(lineas({ ...evento, fechaInicio: en(14, 22), fechaFin: en(15, 2) })).toEqual(['Jue 14 · 22:00 (4h)']);
    expect(lineas(evento, { now: new Date(2027, 0, 14) })).toEqual(['12:40 (1h 45m)']);
  });

  test('en una recurrente, la hora debajo del día', () => {
    expect(lineas(tarea, { recurrente: true })).toEqual(['Mié 6', '12:30h']);
    expect(lineas({ ...evento, fechaInicio: en(2, 15), fechaFin: en(2, 16) }, { recurrente: true })).toEqual(['Sáb 2', '15h']);
    expect(lineas(tarea, { recurrente: true, now: new Date(2027, 0, 6) })).toEqual(['12:30h']);
  });

  test('sin hora, solo el día', () => {
    const sinHora = { tipo: 'TAREA', fechaInicio: en(6, 12), fechaVencimiento: en(6, 12) };
    expect(lineas(sinHora, { recurrente: true })).toEqual(['Mié 6']);
    expect(lineas({ tipo: 'TAREA', fechaInicio: en(6, 13, 30, 14) })).toEqual(['Mié 6']);
  });
});

const depi = (m, d, id = 'abc') => {
  const y = m === 12 ? 2026 : 2027;
  const day = `${y}${String(m).padStart(2, '0')}${String(d).padStart(2, '0')}`;
  return {
    _id: `${id}-${day}`, titulo: 'Depi', tipo: 'EVENTO',
    fechaInicio: new Date(y, m - 1, d, 15).toISOString(), fechaFin: new Date(y, m - 1, d, 16).toISOString(),
    googleCalendarSync: { googleEventId: `${id}_${day}T180000Z` },
  };
};
const luego = (tasks) => collapseRecurring(getUpcomingGroups(tasks, HOY));

test('una serie de eventos ocupa una fila, en su próxima fecha', () => {
  const fechas = [depi(1, 2), depi(1, 30), depi(2, 27), depi(3, 27)];
  const unico = { _id: 'u', tipo: 'EVENTO', fechaInicio: new Date(2027, 0, 14, 12).toISOString(), googleCalendarSync: { googleEventId: 'unico' } };
  const grupos = luego([...fechas, unico]);
  expect(grupos.map((g) => [g.key, g.tareas.map((t) => t._id)])).toEqual([['semana', ['abc-20270102']], ['mesProximo', ['u']]]);
  const { frecuencia, siguientes } = grupos[0].repeticiones.get(fechas[0]);
  expect(frecuencia).toBe('Cada 4 semanas');
  expect(siguientes).toEqual(fechas.slice(1));
  expect(grupos[0].repeticiones.has(unico)).toBe(false);
  expect(getUpcomingItems(grupos)).toHaveLength(5);
});

test('la frecuencia de un evento solo se dice si las fechas la prueban', () => {
  const de = (...f) => [...luego(f)[0].repeticiones.values()][0].frecuencia;
  expect(de(depi(1, 2))).toBe('Se repite');
  expect(de(depi(1, 2), depi(1, 30))).toBe('Se repite');
  expect(de(depi(1, 5), depi(2, 5), depi(3, 5))).toBe('Cada mes');
  expect(de(depi(1, 5), depi(1, 9), depi(2, 5))).toBe('Se repite');
  expect(['FREQ=WEEKLY;INTERVAL=1;BYDAY=WE', 'DTSTART:20261209T120000Z\nRRULE:FREQ=WEEKLY;INTERVAL=2', 'FREQ=MONTHLY', ''].map(describeRrule))
    .toEqual(['Cada semana', 'Cada 2 semanas', 'Cada mes', null]);
});

test('eventos distintos no se mezclan, y los de día completo también se reconocen', () => {
  const key = (googleEventId) => getRecurrenceKey({ googleCalendarSync: { googleEventId } });
  expect(key('abc_20270102')).toBe(key('abc_20270102T180000Z'));
  expect(key('abc_R20270101T180000_20270102T180000Z')).toBe('evento:abc');
  expect(key('abc')).toBeNull();
  expect(luego([depi(1, 14, 'a'), depi(1, 14, 'b')])[0].tareas).toHaveLength(2);
});

test('el ritmo se reconoce aunque se haya movido o falte algún turno', () => {
  const de = (...days) => inferLooseRrule(days.map((d) => new Date(`${d}T12:00:00`)));
  expect(de('2026-09-20', '2026-10-20', '2026-11-20', '2026-12-10', '2027-01-20')).toBe('FREQ=MONTHLY;INTERVAL=1;BYMONTHDAY=20');
  expect(de('2026-08-27', '2026-09-24', '2026-10-22', '2026-11-26', '2026-12-24', '2027-01-26')).toBe('FREQ=MONTHLY;INTERVAL=1;BYDAY=+4TH');
  expect(de('2026-11-17', '2026-11-26', '2026-12-02', '2026-12-09', '2026-12-23', '2026-12-30')).toBe('FREQ=WEEKLY;INTERVAL=1;BYDAY=WE');
  // Pasó de semanal a mensual: cuenta lo reciente
  expect(de('2026-09-23', '2026-09-30', '2026-10-07', '2026-10-14', '2026-11-04', '2026-12-02', '2027-01-06')).toBe('FREQ=MONTHLY;INTERVAL=1;BYDAY=+1WE');
  // Dejó de ser de los domingos y todavía no hay otro ritmo
  expect(de('2026-08-09', '2026-09-27', '2026-10-04', '2026-10-11', '2026-10-14', '2026-10-18', '2026-12-09')).toBeNull();
  expect(de('2026-09-30', '2026-10-07', '2026-10-28', '2026-11-24', '2026-12-30')).toBeNull();
  expect(de('2026-12-30', '2027-01-06')).toBeNull();
});

test('una tarea de una serie detenida va sin frecuencia', () => {
  const t = { _id: 't', serieId: 's', fechaInicio: new Date(2027, 0, 6, 15).toISOString() };
  expect(luego([t])[0].repeticiones.size).toBe(0);
});

test('los tramos dicen qué días abarcan, sin pisarse', () => {
  const enDias = [31, 33, 36, 50, 80].map((d, i) => ({ _id: String(i), fechaInicio: new Date(2026, 11, d, 15).toISOString() }));
  expect(getUpcomingGroups(enDias, HOY).map(({ key, desde, hasta }) => [key, desde.toDateString(), hasta?.toDateString() ?? null])).toEqual([
    ['siguiente', 'Thu Dec 31 2026', 'Thu Dec 31 2026'],
    ['semana', 'Fri Jan 01 2027', 'Sun Jan 03 2027'],
    ['semanaProxima', 'Mon Jan 04 2027', 'Sun Jan 10 2027'],
    ['mesProximo', 'Mon Jan 11 2027', 'Sun Jan 31 2027'],
    ['despues', 'Mon Feb 01 2027', null],
  ]);
  expect(formatTaskRowSchedule(depi(1, 2), HOY, formatTaskWeekday)).toBe('Sáb 2 · 15:00 – 16:00');
  // La hora de la importación no es un horario
  expect(formatTaskRowSchedule({ fechaInicio: new Date(2027, 0, 6, 13, 30, 14).toISOString() }, HOY, formatTaskWeekday)).toBe('Mié 6');
  expect(formatTaskWeekday(new Date(2027, 2, 8), { withMonth: true })).toBe('Lun 8 Mar');
});

describe('turnos previstos', () => {
  let mongo;
  let usuario;
  const dia = (n, h = 18) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    d.setHours(h, 11, 0, 0);
    return d;
  };
  const dayOf = (d) => new Date(d).toDateString();
  let objetivo;
  const serie = (extra) => TareaSeries.create({
    titulo: 'Ledgers', usuario, objetivo, rrule: 'FREQ=WEEKLY;INTERVAL=1', dtstart: dia(-14), googleSerieKey: 'k', activa: true, ...extra,
  });
  const turno = (s, n, extra) => Tareas.create({
    titulo: 'Ledgers', usuario, objetivo, serieId: s._id, fechaInicio: dia(n), fechaFin: dia(n, 19), fechaVencimiento: dia(n, 19),
    googleTasksSync: { enabled: true, syncStatus: 'synced', googleTaskId: `g${Math.random()}` }, ...extra,
  });
  const lista = async (opts = { includePlanned: true }) => JSON.parse(JSON.stringify(
    await getTareasForListRange(usuario, dia(-7, 0), dia(90, 23), opts),
  ));
  const previstos = async () => (await lista()).filter((t) => t.previsto);

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri());
  });
  afterAll(async () => {
    await mongoose.disconnect();
    await mongo.stop();
  });
  beforeEach(async () => {
    usuario = new mongoose.Types.ObjectId();
    objetivo = (await Objetivos.create({ nombre: 'A', usuario }))._id;
  });

  test('se ve el que sigue, con el mismo horario, y no se guarda', async () => {
    await turno(await serie(), 0);
    const [p, ...resto] = await previstos();
    expect(resto).toEqual([]);
    expect([p.fechaInicio, p.fechaFin]).toEqual([dia(7).toISOString(), dia(7, 19).toISOString()]);
    expect(await Tareas.countDocuments({ usuario })).toBe(1);
    const todas = normalizeTaskList(await lista());
    const [grupo] = collapseRecurring(getUpcomingGroups(todas, new Date()));
    expect(grupo.repeticiones.get(grupo.tareas[0])).toEqual({ frecuencia: 'Cada semana', siguientes: [] });
    // Con la lista guardada de otro día, el previsto no pasa por una tarea de hoy
    expect(getTasksForToday(todas, dia(7)).pendientes.filter((t) => t.previsto)).toEqual([]);
    expect((await lista({})).some((t) => t.previsto || t.recurrencia)).toBe(false);
  });

  test('un turno atrasado prevé el siguiente que todavía no llegó', async () => {
    await turno(await serie(), -7);
    expect((await previstos()).map((t) => dayOf(t.fechaInicio))).toEqual([dayOf(dia(7))]);
  });

  test('salta el turno borrado y el que ya es una tarea', async () => {
    const s = await serie({ turnosBorrados: [dia(7).toISOString().slice(0, 10)] });
    await turno(s, 0);
    expect((await previstos()).map((t) => dayOf(t.fechaInicio))).toEqual([dayOf(dia(14))]);
    await turno(s, 14, { googleTasksSync: { enabled: false } });
    expect((await previstos()).map((t) => dayOf(t.fechaInicio))).toEqual([dayOf(dia(21))]);
  });

  test('recién completado se sigue viendo el próximo; si se completó hace días, no', async () => {
    const t = await turno(await serie(), 0, { estado: 'COMPLETADA', completada: true });
    const completar = (completadaEn) => Tareas.collection.updateOne({ _id: t._id }, { $set: { completadaEn } });
    await completar(new Date());
    expect((await previstos()).map((p) => dayOf(p.fechaInicio))).toEqual([dayOf(dia(7))]);
    await completar(dia(-3));
    expect(await previstos()).toEqual([]);
  });

  test('una recurrente de Google sin serie en Foco se reconoce por su historial', async () => {
    const fila = (n, extra) => Tareas.create({
      titulo: 'Billing', usuario, objetivo, fechaInicio: dia(n), fechaVencimiento: dia(n), googleDueHistory: [dia(n)],
      googleTasksSync: { enabled: true, syncStatus: 'synced', googleTaskId: `b${n}` }, ...extra,
    });
    const vieja = { estado: 'CANCELADA', googleTasksSync: { enabled: false, syncStatus: 'unlinked' } };
    await fila(-14, vieja);
    const actual = await fila(0);
    // Dos filas no bastan; reprogramar una misma tarea tampoco es repetirla
    expect(await previstos()).toEqual([]);
    await Tareas.collection.updateOne({ _id: actual._id }, { $set: { googleDueHistory: [dia(-7), dia(0)] } });
    expect(await previstos()).toEqual([]);

    // Movida después: cuenta el día que puso Google
    await Tareas.collection.updateOne({ _id: actual._id }, { $set: { googleDueHistory: [dia(0)] } });
    await fila(-7, { ...vieja, googleDueHistory: [dia(-7), dia(-2)] });
    expect((await previstos()).map((t) => dayOf(t.fechaInicio))).toEqual([dayOf(dia(7))]);
    // El actual, si todavía no llegó, y el previsto son una sola fila
    await Tareas.collection.updateOne({ _id: actual._id }, { $set: { fechaInicio: dia(1), fechaVencimiento: dia(1) } });
    const [grupo, ...otros] = collapseRecurring(getUpcomingGroups(normalizeTaskList(await lista()), new Date()));
    expect(otros).toEqual([]);
    const info = grupo.repeticiones.get(grupo.tareas[0]);
    expect([info.frecuencia, info.siguientes.length]).toEqual(['Cada semana', 1]);
    expect(await TareaSeries.countDocuments({ usuario })).toBe(0);
  });

  test('ni diarias, ni detenidas, ni las que Google ya no tiene abiertas', async () => {
    await turno(await serie({ rrule: 'FREQ=DAILY;INTERVAL=1' }), 0);
    await turno(await serie({ activa: false }), 0);
    await turno(await serie(), 0, { googleTasksSync: { enabled: false } });
    expect(await previstos()).toEqual([]);
  });
});
