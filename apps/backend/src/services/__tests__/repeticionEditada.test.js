/** Elegir, cambiar o quitar la repetición al editar una tarea, y que lista y detalle digan lo mismo. */
import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { collapseRecurring } from '@shared/utils/recurringTurns.js';
import { buildTareaPayload } from '../../../../foco/src/features/tasks/form/buildTareaPayload.js';
import { resolveTareaFormRrule } from '../../../../foco/src/features/tasks/form/tareaRecurrenceFormUtils.js';
import { Objetivos, Tareas, TareaSeries, Users } from '../../models/index.js';
import { getTareasForListRange } from '../../utils/tareasAgendaUtils.js';
import { tareasController } from '../../controllers/tareasController.js';
import service from '../googleTasksService.js';

jest.setTimeout(60000);

const LIST = 'L1';
let mongo;
let google;
let usuario;
let objetivo;

const dia = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  d.setHours(12, 0, 0, 0);
  return d;
};
const due = (n) => Tareas.formatGoogleDueDateOnly(dia(n));
const json = (doc) => JSON.parse(JSON.stringify(doc));
const notFound = () => Object.assign(new Error('Not Found'), { status: 404 });
const agregar = (body) => {
  const g = { id: `T${google.size + 1}`, status: 'needsAction', ...body, updated: new Date(Date.now() - 1000).toISOString() };
  Object.keys(g).forEach((k) => { if (g[k] === null) delete g[k]; });
  google.set(g.id, g);
  return g;
};
const api = {
  tasklists: {
    list: async () => ({ data: { items: [{ id: LIST, title: 'A' }] } }),
    get: async () => ({ data: { id: LIST } }),
    update: async () => ({ data: {} }),
  },
  tasks: {
    list: async () => ({ data: { items: [...google.values()].map((t) => ({ ...t })) } }),
    get: async ({ task }) => {
      if (!google.has(task)) throw notFound();
      return { data: { ...google.get(task) } };
    },
    patch: async ({ task, requestBody }) => {
      const t = google.get(task);
      if (!t) throw notFound();
      Object.assign(t, requestBody, { updated: new Date().toISOString() });
      Object.keys(t).forEach((k) => { if (t[k] === null) delete t[k]; });
      return { data: { ...t } };
    },
    insert: async ({ requestBody }) => ({ data: { ...agregar(requestBody) } }),
  },
};
const sync = async () => {
  const r = await service.fullSyncWithUser(await Users.findById(usuario), { fullImport: true });
  expect(r.tareas.fromGoogle.errors).toEqual([]);
  expect(r.tareas.toGoogle.errors).toEqual([]);
};
async function put(id, body) {
  const res = { code: 200, status(c) { this.code = c; return this; }, json(d) { this.body = d; return this; } };
  await tareasController.update({ params: { id: String(id) }, body: json(body), user: { id: String(usuario) } }, res);
  return { code: res.code, body: json(res.body) };
}
const lista = async () => json(await getTareasForListRange(usuario, dia(-7), dia(90), { includePlanned: true }));
const fila = async (id) => (await lista()).find((t) => t._id === String(id));
/** Lo que hace el detalle: abre la fila de la lista, cambia algo y guarda. */
const editar = async (id, cambios) => {
  const tarea = await fila(id);
  return put(id, buildTareaPayload({ ...tarea, rrule: resolveTareaFormRrule(tarea), ...cambios }, { editingTarea: tarea }));
};
const leyenda = async (id) => {
  const [grupo] = collapseRecurring([{ tareas: (await lista()).filter((t) => !t.completada) }]);
  return [...grupo.repeticiones].find(([t]) => t._id === String(id))?.[1].frecuencia || null;
};
async function importada(n = 5) {
  const g = agregar({ title: 'Sprint', due: due(n) });
  await sync();
  return { g, t: await Tareas.findOne({ usuario }) };
}
const abiertas = () => Tareas.find({ usuario, estado: 'PENDIENTE' });

beforeAll(async () => {
  ['log', 'warn', 'error'].forEach((m) => jest.spyOn(console, m).mockImplementation(() => {}));
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Tareas.init();
  await Tareas.collection.dropIndex('usuario_1_googleCalendarSync.googleEventId_1_googleCalendarSync.googleCalendarId_1');
  service.getTasksApi = () => api;
  service.setUserCredentials = (id) => Users.findById(id);
  service.retryDelay = 1;
});
afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});
beforeEach(async () => {
  await Promise.all([Tareas, TareaSeries, Objetivos, Users].map((M) => M.deleteMany({})));
  google = new Map();
  usuario = new mongoose.Types.ObjectId();
  await Users.collection.insertOne({
    _id: usuario,
    email: 'test@example.test',
    googleTasksConfig: { enabled: true, syncDirection: 'bidirectional', lastSync: new Date(Date.now() - 86400000) },
  });
  objetivo = await Objetivos.create({
    nombre: 'A', usuario, googleTasksSync: { enabled: true, googleTaskListId: LIST },
  });
});

test('«Cada semana» en una tarea de Google queda guardada, se ve y sobrevive a la sync', async () => {
  const { g, t } = await importada();
  expect(await leyenda(t._id)).toBeNull();
  const { body } = await editar(t._id, { rrule: 'FREQ=WEEKLY;INTERVAL=1' });
  expect(body.recurrencia).toMatch(/^FREQ=WEEKLY;INTERVAL=1;BYDAY=/);
  for (let i = 0; i < 2; i += 1) {
    expect(await leyenda(t._id)).toBe('Cada semana');
    expect(resolveTareaFormRrule(await fila(t._id))).toBe(body.recurrencia);
    await sync();
  }
  expect([...google.keys()]).toEqual([g.id]);
  expect(await TareaSeries.countDocuments()).toBe(1);
  expect(await abiertas()).toHaveLength(1);
});

test.each(['Google', 'Foco'])('al completarla en %s, el turno que abre Google no se duplica', async (donde) => {
  const { g, t } = await importada(0);
  await editar(t._id, { rrule: 'FREQ=WEEKLY;INTERVAL=1' });
  await sync();
  if (donde === 'Foco') await editar(t._id, { estado: 'COMPLETADA', completada: true });
  else Object.assign(g, { status: 'completed', completed: new Date().toISOString(), updated: new Date(Date.now() + 1000).toISOString() });
  await sync();
  const nueva = agregar({ title: 'Sprint', due: due(7), notes: g.notes });
  await sync();
  await sync();
  expect([...google.keys()]).toEqual([g.id, nueva.id]);
  const [siguiente, ...otras] = await abiertas();
  expect(otras).toHaveLength(0);
  expect(siguiente.googleTasksSync.googleTaskId).toBe(nueva.id);
  expect(await TareaSeries.countDocuments()).toBe(1);
  expect(await leyenda(siguiente._id)).toBe('Cada semana');
});

test('cambiarla y quitarla: ni la sync ni las notas de Google la devuelven', async () => {
  const { g, t } = await importada();
  await editar(t._id, { rrule: 'FREQ=WEEKLY;INTERVAL=1' });
  await sync();
  expect(g.notes).toMatch(/FREQ=WEEKLY/);
  await editar(t._id, { rrule: 'FREQ=MONTHLY;INTERVAL=1' });
  await sync();
  expect(await leyenda(t._id)).toBe('Cada mes');
  await editar(t._id, { rrule: null });
  expect(await leyenda(t._id)).toBeNull();
  await sync();
  await sync();
  expect(await leyenda(t._id)).toBeNull();
  expect(resolveTareaFormRrule(await fila(t._id))).toBeNull();
  expect(g.notes || '').not.toMatch(/FREQ=/);
  expect(await TareaSeries.countDocuments()).toBe(1);
  // Y se puede volver a elegir
  await editar(t._id, { rrule: 'FREQ=WEEKLY;INTERVAL=1' });
  await sync();
  expect(await leyenda(t._id)).toBe('Cada semana');
});

describe('repetición deducida del historial de Google', () => {
  let t;
  beforeEach(async () => {
    const crear = (n, extra) => Tareas.create({
      titulo: 'Ledgers', usuario, objetivo: objetivo._id, fechaInicio: dia(n), fechaVencimiento: dia(n), ...extra,
    });
    for (const n of [-23, -16, -9]) {
      await crear(n, { estado: 'COMPLETADA', completada: true, googleDueHistory: [dia(n)],
        googleTasksSync: { enabled: true, googleTaskId: `G${n}`, googleTaskListId: LIST, syncStatus: 'synced' },
      });
    }
    t = await crear(5, { googleTasksSync: { enabled: true, googleTaskId: 'G', googleTaskListId: LIST, syncStatus: 'synced' } });
  });

  test('el detalle dice lo mismo que la lista y guardar otra cosa no la toca', async () => {
    expect(await leyenda(t._id)).toBe('Cada semana');
    expect(resolveTareaFormRrule(await fila(t._id))).toMatch(/FREQ=WEEKLY/);
    const { body } = await editar(t._id, { titulo: 'Ledgers', prioridad: 'ALTA' });
    expect(body.recurrencia).toMatch(/FREQ=WEEKLY/);
    expect(await TareaSeries.countDocuments()).toBe(0);
  });

  test('«No se repite» la detiene y no se vuelve a deducir', async () => {
    await editar(t._id, { rrule: null });
    expect(await leyenda(t._id)).toBeNull();
    expect((await fila(t._id)).recurrencia).toBeNull();
  });
});

test('una app abierta con la versión anterior no detiene la serie', async () => {
  const { t } = await importada();
  await editar(t._id, { rrule: 'FREQ=WEEKLY;INTERVAL=1' });
  await put(t._id, { titulo: 'Sprint', rrule: null });
  expect(await leyenda(t._id)).toBe('Cada semana');
});

test('una regla que no existe se rechaza sin guardar nada', async () => {
  const { t } = await importada();
  for (const rrule of ['cada tanto', 'FREQ=WEEKLY;BYDAY=XX', 'FREQ=WEEKLY;COUNT=1']) {
    expect((await editar(t._id, { titulo: 'Otro', rrule })).code).toBe(400);
  }
  expect((await fila(t._id)).titulo).toBe('Sprint');
});
