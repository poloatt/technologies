/** Turnos de series: uno por día, aunque varios procesos lo generen a la vez. */
import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Objetivos, Tareas, TareaSeries } from '../../models/index.js';
import {
  ensureOpenRecurringPeriods,
  generateNextSerieInstance,
  reconcileSeriesFromGoogle,
} from '../googleTasksRecurrenceService.js';

jest.setTimeout(60000);

let mongo;
const usuario = new mongoose.Types.ObjectId();
const objetivo = new mongoose.Types.ObjectId();
const DAY = 24 * 60 * 60 * 1000;
const at = (days) => {
  const d = new Date(Date.now() + days * DAY);
  d.setHours(12, 30, 0, 0);
  return d;
};

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Tareas.init();
  await Objetivos.collection.insertOne({ _id: objetivo, usuario, nombre: 'Objetivo' });
  // En producción no existe; en una base limpia solo admite una tarea sin evento
  await Tareas.collection.dropIndex(
    'usuario_1_googleCalendarSync.googleEventId_1_googleCalendarSync.googleCalendarId_1',
  );
});
afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});
beforeEach(() => Promise.all([Tareas.deleteMany({}), TareaSeries.deleteMany({})]));

async function diaria({ activa = true, startDays = -1 } = {}) {
  const serie = await TareaSeries.create({
    titulo: 'Farmacia', usuario, objetivo, rrule: 'FREQ=DAILY;INTERVAL=1', dtstart: at(-10), activa,
  });
  const ayer = await Tareas.create({
    titulo: 'Farmacia', usuario, objetivo, serieId: serie._id,
    fechaInicio: at(startDays), fechaVencimiento: at(startDays), estado: 'PENDIENTE',
  });
  return { serie, ayer };
}
const deHoy = () => ({ fechaInicio: { $gt: new Date(at(0).getTime() - DAY / 2) } });
const total = (extra = {}) => Tareas.countDocuments({ usuario, ...extra });

test('varios procesos a la vez crean un solo turno', async () => {
  await diaria();
  const creados = await Promise.all([1, 2, 3, 4].map(() => ensureOpenRecurringPeriods(usuario)));
  expect(await total()).toBe(2);
  expect(creados.reduce((a, b) => a + b, 0)).toBe(1);
});

test('completar a la vez que se carga la agenda crea un solo turno', async () => {
  const { ayer } = await diaria();
  await Promise.all([
    generateNextSerieInstance(null, ayer, usuario),
    ensureOpenRecurringPeriods(usuario),
    generateNextSerieInstance(null, ayer, usuario),
  ]);
  expect(await total()).toBe(2);
});

test('un turno cancelado no renace', async () => {
  await diaria();
  await ensureOpenRecurringPeriods(usuario);
  await Tareas.updateOne(deHoy(), { estado: 'CANCELADA' });
  await ensureOpenRecurringPeriods(usuario);
  expect(await total()).toBe(2);
  expect(await total({ estado: 'PENDIENTE' })).toBe(1);
});

test('un turno movido a otro día no se vuelve a crear', async () => {
  await diaria();
  await ensureOpenRecurringPeriods(usuario);
  await Tareas.updateOne(
    deHoy(),
    { fechaInicio: at(3), fechaVencimiento: at(3) },
  );
  await ensureOpenRecurringPeriods(usuario);
  expect(await total()).toBe(2);
});

test('completar salta el turno cancelado y sigue la serie', async () => {
  const { ayer } = await diaria();
  await ensureOpenRecurringPeriods(usuario);
  await Tareas.updateOne(deHoy(), { estado: 'CANCELADA' });
  const next = await generateNextSerieInstance(null, ayer, usuario);
  expect(next.estado).toBe('PENDIENTE');
  expect(next.fechaInicio.toISOString().slice(0, 10)).toBe(at(1).toISOString().slice(0, 10));
});

test('una serie desactivada no genera turnos ni revive por uno viejo', async () => {
  const { serie, ayer } = await diaria({ activa: false });
  await ensureOpenRecurringPeriods(usuario);
  expect(await total()).toBe(1);
  await Tareas.create({
    titulo: 'Farmacia', usuario, objetivo, serieId: serie._id, estado: 'CANCELADA',
    fechaInicio: at(0), fechaVencimiento: at(0),
  });
  expect(await generateNextSerieInstance(null, ayer, usuario)).toBeNull();
  expect((await TareaSeries.findById(serie._id)).activa).toBe(false);
});

test('la sync no crea una segunda serie con los turnos locales', async () => {
  const { serie } = await diaria();
  await ensureOpenRecurringPeriods(usuario);
  await Tareas.updateMany({}, {
    $set: { 'googleTasksSync.googleTaskListId': 'L1', descripcion: 'Recurrencia: FREQ=DAILY;INTERVAL=1' },
  });
  await reconcileSeriesFromGoogle(usuario, objetivo, 'L1', []);
  expect(await TareaSeries.countDocuments()).toBe(1);
  expect(await total({ serieId: serie._id })).toBe(2);
});
