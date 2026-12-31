/** Mover una tarea atrasada: queda una sola vez, en su día nuevo, desde el menú o el formulario. */
import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { getAnchorDate, getTasksForDay } from '@shared/utils/agendaRules.js';
import { taskToCalendarEvent } from '@foco/features/agenda/utils/agendaCalendarUtils.js';
import { followDeadline, moveTaskToDay } from '@foco/features/tasks/utils/taskScheduleMove.js';
import { normalizeTaskList } from '@shared/utils/taskListUtils.js';
import { buildTareaPayload } from '../../../../foco/src/features/tasks/form/buildTareaPayload.js';
import { Objetivos, Tareas, TareaSeries } from '../../models/index.js';
import { getTareasForAgendaRange, getTareasForListRange } from '../../utils/tareasAgendaUtils.js';
import {
  ensureOpenRecurringPeriods, generateNextSerieInstance, materializeVirtualOccurrence,
} from '../googleTasksRecurrenceService.js';

jest.setTimeout(60000);

let mongo;
const usuario = new mongoose.Types.ObjectId();
const objetivo = new mongoose.Types.ObjectId();
const dia = (n, h = 10, m = 30) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  d.setHours(h, m, 0, 0);
  return d;
};
const offset = (d) => Math.round((new Date(d).setHours(12, 0, 0, 0) - dia(0, 12, 0)) / 86400000);

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  // Como la conexión real: la API estricta rechaza operaciones que una base suelta admite
  await mongoose.connect(mongo.getUri(), { serverApi: { version: '1', strict: true, deprecationErrors: true } });
  await Tareas.init();
  await Objetivos.collection.insertOne({ _id: objetivo, usuario, nombre: 'Objetivo' });
  await Tareas.collection.dropIndex(
    'usuario_1_googleCalendarSync.googleEventId_1_googleCalendarSync.googleCalendarId_1',
  );
});
afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});
beforeEach(() => Promise.all([Tareas.deleteMany({}), TareaSeries.deleteMany({})]));

/** Directo en la base: así también se prueban filas antiguas, sin los valores por defecto. */
const crear = async (extra) => {
  const { insertedId } = await Tareas.collection.insertOne({
    titulo: 'Tarea', usuario, objetivo, tipo: 'TAREA', estado: 'PENDIENTE', completada: false, googleTasksSync: {}, ...extra,
  });
  return Tareas.findById(insertedId);
};
const json = (doc) => JSON.parse(JSON.stringify(doc));

/** Días (contados desde hoy) en que se ve algo pendiente: en la lista y en el calendario. */
async function dondeSeVe() {
  const lista = normalizeTaskList(json(await getTareasForListRange(usuario, dia(-10), dia(20))));
  const agenda = json(await getTareasForAgendaRange(usuario, dia(-10), dia(20), { completedInRange: true }));
  const abiertas = agenda.filter((t) => t.estado === 'PENDIENTE');
  return {
    lista: lista.map((t) => offset(getAnchorDate(t))).sort((a, b) => a - b),
    calendario: abiertas.map((t) => offset(taskToCalendarEvent(t).start)).sort((a, b) => a - b),
  };
}

const formas = {
  menu: (t, n) => moveTaskToDay(t, dia(n, 0, 0)),
  // Lo que hace el formulario al elegir otro día: mueve el inicio y arrastra fin y límite
  formulario: (t, n) => {
    const prev = new Date(t.fechaInicio || t.fechaVencimiento);
    const inicio = new Date(prev);
    inicio.setFullYear(dia(n).getFullYear(), dia(n).getMonth(), dia(n).getDate());
    const fin = t.fechaFin ? new Date(inicio.getTime() + (new Date(t.fechaFin) - prev)) : null;
    return buildTareaPayload({
      ...t, fechaInicio: inicio, fechaFin: fin,
      fechaVencimiento: followDeadline({ deadline: t.fechaVencimiento, prevStart: prev, nextStart: inicio }),
    }, { editingTarea: t });
  },
};
const mover = async (t, n, forma) => Tareas.findByIdAndUpdate(t._id, formas[forma](json(t), n), { new: true });

describe.each(['menu', 'formulario'])('desde el %s', (forma) => {
  test.each([
    ['sin hora', () => ({ fechaInicio: dia(-3, 12, 0), fechaVencimiento: dia(-3, 12, 0) })],
    ['con hora', () => ({ fechaInicio: dia(-3), fechaFin: dia(-3, 11), fechaVencimiento: dia(-3, 11) })],
    ['solo con límite', () => ({ fechaVencimiento: dia(-3, 12, 0) })],
    ['empezó antes de su límite', () => ({ fechaInicio: dia(-9), fechaFin: dia(-9, 11), fechaVencimiento: dia(-3, 12, 0) })],
  ])('suelta %s', async (_, fechas) => {
    const t = await crear(fechas());
    for (const n of [0, 1, 5]) {
      const movida = await mover(await Tareas.findById(t._id), n, forma);
      expect([n, await dondeSeVe()]).toEqual([n, { lista: [n], calendario: [n] }]);
      expect(movida.fechaFin ? movida.fechaFin - movida.fechaInicio : 0).toBeGreaterThanOrEqual(0);
    }
  });

  const semanal = async (conClave) => {
    const serie = await TareaSeries.create({
      titulo: 'Semanal', usuario, objetivo, rrule: 'FREQ=WEEKLY;INTERVAL=1', dtstart: dia(-3), activa: true,
    });
    return crear({
      titulo: 'Semanal', serieId: serie._id, fechaInicio: dia(-3), fechaVencimiento: dia(-3),
      ...(conClave ? { serieOcurrencia: `${serie._id}|${dia(-3).toISOString().slice(0, 10)}` } : {}),
    });
  };

  test.each([true, false])('un turno de una serie (con clave: %s)', async (conClave) => {
    const t = await semanal(conClave);
    expect((await dondeSeVe()).lista).toEqual([-3, 4, 11, 18]);
    await mover(t, 1, forma);
    await ensureOpenRecurringPeriods(usuario);
    expect(await dondeSeVe()).toEqual({ lista: [1, 4, 11, 18], calendario: [1, 4, 11, 18] });
    await mover(await Tareas.findById(t._id), 2, forma);
    expect((await dondeSeVe()).lista).toEqual([2, 4, 11, 18]);
  });

  test('cancelar o completar un turno movido no lo hace reaparecer', async () => {
    const t = await semanal(true);
    await mover(t, 0, forma);
    const hecha = await Tareas.findByIdAndUpdate(t._id, { estado: 'COMPLETADA', completada: true }, { new: true });
    await generateNextSerieInstance(null, hecha, usuario);
    expect((await dondeSeVe()).calendario).toEqual([4, 11, 18]);
    await Tareas.findByIdAndUpdate(t._id, { estado: 'CANCELADA', completada: false });
    expect((await dondeSeVe()).lista).toEqual([4, 11, 18]);
  });

  test('un turno atrasado que solo se dibujaba se puede mover', async () => {
    const serie = await TareaSeries.create({
      titulo: 'Semanal', usuario, objetivo, rrule: 'FREQ=WEEKLY;INTERVAL=1', dtstart: dia(-3), activa: true,
    });
    const dibujado = (await getTareasForListRange(usuario, dia(-10), dia(0)))[0];
    expect(dibujado.virtual).toBe(true);
    const [t, repetida] = await Promise.all([1, 2].map(() => materializeVirtualOccurrence(usuario, dibujado._id)));
    expect(String(t._id)).toBe(String(repetida._id));
    expect(t.fechaInicio).toEqual(serie.dtstart);
    await mover(t, 0, forma);
    expect(await dondeSeVe()).toEqual({ lista: [0, 4, 11, 18], calendario: [0, 4, 11, 18] });
  });

  test('una movida a un día con otro turno no lo oculta ni queda oculta', async () => {
    const t = await semanal(true);
    await mover(t, 4, forma);
    expect(await dondeSeVe()).toEqual({ lista: [4, 4, 11, 18], calendario: [4, 4, 11, 18] });
    await Tareas.findByIdAndUpdate(t._id, { estado: 'COMPLETADA', completada: true });
    expect((await dondeSeVe()).calendario).toEqual([4, 11, 18]);
  });

  test.each([
    ['creada en Foco', { exportInstances: true }],
    ['que viene de Google', {}],
  ])('serie %s con turnos en Google', async (_, googleTasksSync) => {
    const serie = await TareaSeries.create({
      titulo: 'Semanal', usuario, objetivo, rrule: 'FREQ=WEEKLY;INTERVAL=1', dtstart: dia(-10), activa: true,
      googleSerieKey: `clave-${forma}-${_}`, googleTasksSync: { enabled: true, ...googleTasksSync },
    });
    const turno = (n, id) => crear({
      titulo: 'Semanal', serieId: serie._id, fechaInicio: dia(n), fechaVencimiento: dia(n),
      googleTasksSync: id ? { enabled: true, googleTaskId: id } : {},
    });
    const atrasada = await turno(-3);
    await turno(4, 'gt-1');
    await mover(atrasada, 0, forma);
    await ensureOpenRecurringPeriods(usuario);
    const ve = await dondeSeVe();
    expect(ve.lista.filter((n) => n > -10 && n < 11)).toEqual([0, 4]);
    expect(ve.calendario.filter((n) => n > -10 && n < 11)).toEqual([0, 4]);
  });
});
