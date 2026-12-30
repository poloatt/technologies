/**
 * Sync Foco ↔ Google Tasks con MongoDB en memoria y un Google simulado.
 * Cubre lo que perdía, revertía o duplicaba tareas.
 */
import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { google } from 'googleapis';
import { Tareas, TareaSeries, Objetivos, Users } from '../../models/index.js';
import { ensureOpenRecurringPeriods } from '../googleTasksRecurrenceService.js';
import service from '../googleTasksService.js';
import { tareasController } from '../../controllers/tareasController.js';

jest.setTimeout(60000);

const DAY = 24 * 60 * 60 * 1000;
const httpError = (status, message = 'error') => Object.assign(new Error(message), { status });

class FakeGoogle {
  constructor() {
    this.lists = new Map();
    this.seq = 0;
    this.before = {};
    const run = async (name, params) => {
      if (this.before[name]) await this.before[name](params);
    };
    const list = (id) => {
      if (!this.lists.has(id)) throw httpError(404, 'Not Found');
      return this.lists.get(id);
    };
    const task = (l, id) => {
      const found = list(l).tasks.get(id);
      if (!found) throw httpError(404, 'Not Found');
      return found;
    };
    this.api = {
      tasklists: {
        list: async () => ({ data: { items: [...this.lists.values()].map(({ id, title }) => ({ id, title })) } }),
        get: async ({ tasklist }) => ({ data: { id: list(tasklist).id } }),
        insert: async ({ requestBody }) => ({ data: { id: this.addList(requestBody.title), title: requestBody.title } }),
        update: async ({ tasklist, requestBody }) => { list(tasklist).title = requestBody.title; return { data: {} }; },
      },
      tasks: {
        list: async (p) => {
          await run('list', p);
          return {
            data: {
              items: [...list(p.tasklist).tasks.values()]
                .filter((t) => (!p.updatedMin || t.updated >= p.updatedMin) && (p.showDeleted || !t.deleted))
                .map((t) => ({ ...t })),
            },
          };
        },
        get: async (p) => ({ data: { ...task(p.tasklist, p.task) } }),
        patch: async (p) => {
          await run('patch', p);
          const t = task(p.tasklist, p.task);
          Object.assign(t, p.requestBody, { updated: new Date().toISOString() });
          return { data: { ...t } };
        },
        insert: async (p) => {
          const t = this.addTask(p.tasklist, p.requestBody);
          await run('insert', p);
          return { data: { ...t } };
        },
        move: async (p) => {
          await run('move', p);
          const t = task(p.tasklist, p.task);
          list(p.tasklist).tasks.delete(p.task);
          list(p.destinationTasklist).tasks.set(t.id, t);
          return { data: { ...t } };
        },
        delete: async (p) => { task(p.tasklist, p.task).deleted = true; return {}; },
      },
    };
  }

  addList(title) {
    const id = `L${this.seq += 1}`;
    this.lists.set(id, { id, title, tasks: new Map() });
    return id;
  }

  addTask(listId, body, ageDays = 0) {
    const t = {
      id: `T${this.seq += 1}`,
      status: 'needsAction',
      ...body,
      updated: new Date(Date.now() - ageDays * DAY).toISOString(),
    };
    this.lists.get(listId).tasks.set(t.id, t);
    return t;
  }

  live(listId) {
    return [...this.lists.get(listId).tasks.values()].filter((t) => !t.deleted);
  }
}

let mongo;
let fake;
let userId;
let getTasksApi;

const inDays = (n) => {
  const d = new Date(Date.now() + n * DAY);
  d.setHours(12, 0, 0, 0);
  return d;
};
const due = (n) => Tareas.formatGoogleDueDateOnly(inDays(n));
const stored = (t) => Tareas.collection.findOne({ _id: t._id });
const all = () => Tareas.collection.find({ usuario: userId }).toArray();
const sync = async (options) => service.fullSyncWithUser(await Users.findById(userId), options);
const objetivo = (nombre, googleTaskListId) => Objetivos.create({
  nombre, usuario: userId, googleTasksSync: { enabled: true, googleTaskListId },
});

/** Tarea ya sincronizada; `fields` se escribe directo para no pasar por los hooks. */
async function synced(obj, listId, googleTask, fields = {}) {
  const t = await Tareas.create({
    titulo: googleTask.title,
    usuario: userId,
    objetivo: obj._id,
    fechaInicio: inDays(1),
    fechaVencimiento: inDays(1),
    subtareas: fields.subtareas,
    googleTasksSync: {
      enabled: true,
      syncStatus: 'synced',
      needsSync: false,
      localVersion: 1,
      lastSyncedLocalVersion: 1,
      updated: new Date(Date.now() - 3 * DAY),
      googleTaskId: googleTask.id,
      googleTaskListId: listId,
    },
  });
  const { subtareas, ...rest } = fields;
  if (Object.keys(rest).length) await Tareas.collection.updateOne({ _id: t._id }, { $set: rest });
  return t;
}

/** PUT /api/tareas/:id tal como lo manda el frontend. */
async function put(t, body) {
  const res = { status() { return this; }, json(d) { this.body = d; return this; } };
  await tareasController.update({ params: { id: String(t._id) }, body, user: { id: String(userId) } }, res);
  return res.body;
}

async function setup() {
  const listId = fake.addList('A');
  const obj = await objetivo('A', listId);
  const g = fake.addTask(listId, { title: 'x', due: due(1) }, 3);
  return { listId, obj, g };
}

beforeAll(async () => {
  ['log', 'warn', 'error'].forEach((m) => jest.spyOn(console, m).mockImplementation(() => {}));
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Tareas.init().catch(() => {});
  // Este índice (sparse compuesto) hoy impide la segunda tarea sin evento de Calendar.
  await Tareas.collection
    .dropIndex('usuario_1_googleCalendarSync.googleEventId_1_googleCalendarSync.googleCalendarId_1')
    .catch(() => {});
  getTasksApi = service.getTasksApi;
  service.getTasksApi = () => fake.api;
  service.retryDelay = 1;
  service.rateLimitDelay = 1;
  jest.spyOn(google.auth.OAuth2.prototype, 'request').mockRejectedValue(new Error('sin red en tests'));
});

afterAll(async () => {
  service.getTasksApi = getTasksApi;
  await mongoose.disconnect();
  await mongo?.stop();
});

beforeEach(async () => {
  await Promise.all([Tareas.deleteMany({}), Objetivos.deleteMany({}), Users.deleteMany({})]);
  fake = new FakeGoogle();
  userId = new mongoose.Types.ObjectId();
  await Users.collection.insertOne({
    _id: userId,
    email: 'test@example.test',
    googleTasksConfig: {
      enabled: true,
      accessToken: 'a',
      refreshToken: 'r',
      syncDirection: 'bidirectional',
      lastSync: new Date(Date.now() - 15 * 60 * 1000),
    },
  });
});

describe('marca de pendiente', () => {
  test('findByIdAndUpdate con claves sueltas marca y sube la versión', async () => {
    const { listId, obj, g } = await setup();
    const t = await synced(obj, listId, g);
    await Tareas.findByIdAndUpdate(t._id, { estado: 'COMPLETADA', completada: true });
    expect((await stored(t)).googleTasksSync).toMatchObject({
      needsSync: true, syncStatus: 'pending', localVersion: 2, googleTaskId: g.id,
    });
  });

  test('save() persiste la marca', async () => {
    const { listId, obj, g } = await setup();
    const t = await synced(obj, listId, g, { subtareas: [{ titulo: 's1' }, { titulo: 's2' }] });
    const doc = await Tareas.findById(t._id);
    doc.subtareas[0].completada = true;
    await doc.save();
    expect((await stored(t)).googleTasksSync).toMatchObject({ needsSync: true, localVersion: 2 });
  });

  test('un update sin cambios de contenido no marca', async () => {
    const { listId, obj, g } = await setup();
    const t = await synced(obj, listId, g);
    await Tareas.findByIdAndUpdate(t._id, { titulo: 'x', prioridad: 'ALTA' });
    expect((await stored(t)).googleTasksSync.needsSync).toBe(false);
  });

  test('una copia vieja del cliente no borra el googleTaskId', async () => {
    const { listId, obj, g } = await setup();
    const t = await synced(obj, listId, g);
    await put(t, {
      titulo: 'editada',
      googleTasksSync: { enabled: true, googleTaskId: null, googleTaskListId: null, needsSync: true, localVersion: 0 },
    });
    expect((await stored(t)).googleTasksSync).toMatchObject({
      googleTaskId: g.id, googleTaskListId: listId, localVersion: 2, needsSync: true,
    });
  });
});

describe('no revertir cambios locales', () => {
  test('completada en Foco sin exportar: la sync la envía, no la reabre', async () => {
    const { listId, obj, g } = await setup();
    const t = await synced(obj, listId, g);
    await Tareas.findByIdAndUpdate(t._id, { estado: 'COMPLETADA', completada: true });
    await sync();
    expect(await stored(t)).toMatchObject({ estado: 'COMPLETADA', completada: true });
    expect(g.status).toBe('completed');
  });

  test('reabierta en Foco sin exportar: la sync no la vuelve a cerrar', async () => {
    const { listId, obj, g } = await setup();
    g.status = 'completed';
    const t = await synced(obj, listId, g, {
      estado: 'COMPLETADA', completada: true, fechaInicio: inDays(-1), fechaVencimiento: inDays(-1),
    });
    await Tareas.findByIdAndUpdate(t._id, { estado: 'PENDIENTE', completada: false });
    await sync();
    expect((await stored(t)).estado).toBe('PENDIENTE');
    expect(g.status).toBe('needsAction');
  });

  test('editar durante el export termina con la última versión en Google', async () => {
    const { listId, obj, g } = await setup();
    const t = await synced(obj, listId, g);
    await put(t, { titulo: 'v1' });
    fake.before.patch = async () => {
      fake.before.patch = null;
      await put(t, { titulo: 'v2' });
    };
    await service.syncSpecificTask(userId, t._id);
    expect(g.title).toBe('v2');
    expect(await stored(t)).toMatchObject({ titulo: 'v2', googleTasksSync: { needsSync: false } });
  });

  test('editar durante el import conserva lo local', async () => {
    const { listId, obj, g } = await setup();
    const t = await synced(obj, listId, g);
    const doc = await Tareas.findById(t._id);
    doc.titulo = 'desde google';
    await put(t, { titulo: 'local' });
    expect(await service.saveGoogleImport(doc)).toBe(false);
    expect(await stored(t)).toMatchObject({ titulo: 'local', googleTasksSync: { needsSync: true } });
  });

  test('un export fallido queda pendiente y se reintenta', async () => {
    const { listId, obj, g } = await setup();
    const t = await synced(obj, listId, g);
    await put(t, { titulo: 'nuevo' });
    fake.before.patch = () => { fake.before.patch = null; throw httpError(400, 'boom'); };
    await expect(service.syncSpecificTask(userId, t._id)).rejects.toThrow('boom');
    await sync();
    expect(g.title).toBe('nuevo');
  });
});

describe('no cancelar de más', () => {
  test('cambios hechos en Google se importan', async () => {
    const { listId, obj, g } = await setup();
    const t = await synced(obj, listId, g);
    Object.assign(g, { title: 'renombrada', status: 'completed', updated: new Date().toISOString() });
    await sync();
    expect(await stored(t)).toMatchObject({ titulo: 'renombrada', estado: 'COMPLETADA' });
  });

  test('convertida en subtarea en Google sigue activa', async () => {
    const { listId, obj, g } = await setup();
    const t = await synced(obj, listId, g);
    g.parent = fake.addTask(listId, { title: 'padre' }, 3).id;
    await sync();
    expect((await stored(t)).estado).toBe('PENDIENTE');
  });

  test.each([['A', 'B', 0], ['B', 'A', 0], ['A', 'B', 3], ['B', 'A', 3]])(
    'movida en Google de %s a %s (modificada hace %i días) cambia de objetivo',
    async (from, to, ageDays) => {
      const lists = { A: fake.addList('A'), B: fake.addList('B') };
      const objs = { A: await objetivo('A', lists.A), B: await objetivo('B', lists.B) };
      const g = fake.addTask(lists[from], { title: 'x', due: due(1) }, ageDays);
      const t = await synced(objs[from], lists[from], g);
      fake.lists.get(lists[from]).tasks.delete(g.id);
      fake.lists.get(lists[to]).tasks.set(g.id, g);
      await sync();
      await sync();
      const docs = await all();
      expect(docs).toHaveLength(1);
      expect(docs[0]).toMatchObject({ _id: t._id, estado: 'PENDIENTE' });
      expect(String(docs[0].objetivo)).toBe(String(objs[to]._id));
    },
  );

  test('movida a una lista sin objetivo no se cancela', async () => {
    const { listId, obj, g } = await setup();
    const otra = fake.addList('Sin objetivo');
    const t = await synced(obj, listId, g);
    fake.lists.get(listId).tasks.delete(g.id);
    fake.lists.get(otra).tasks.set(g.id, g);
    await sync();
    expect((await stored(t)).estado).toBe('PENDIENTE');
  });

  test('borrada en Google: la abierta se archiva y la hecha queda en el historial', async () => {
    const { listId, obj, g } = await setup();
    const g2 = fake.addTask(listId, { title: 'hecha', status: 'completed' }, 3);
    const abierta = await synced(obj, listId, g);
    const hecha = await synced(obj, listId, g2, { estado: 'COMPLETADA', completada: true });
    g.deleted = true;
    g2.deleted = true;
    await sync();
    expect(await stored(abierta)).toMatchObject({
      estado: 'CANCELADA', googleTasksSync: { googleTaskId: null, enabled: false, syncStatus: 'unlinked' },
    });
    expect(await stored(hecha)).toMatchObject({ estado: 'COMPLETADA', completada: true });

    // Reactivarla a mano no debe volver a cancelarse, ni reconectar revivirla en Google
    await Tareas.findByIdAndUpdate(abierta._id, { estado: 'PENDIENTE' });
    await service.enableGoogleTasksForAllUserTasks(userId);
    await sync();
    expect((await stored(abierta)).estado).toBe('PENDIENTE');
    expect(fake.live(listId)).toHaveLength(0);
  });

  test('exportada mientras corre el import no se da por borrada', async () => {
    const { listId, obj } = await setup();
    const listB = fake.addList('B');
    await objetivo('B', listB);
    const t = await synced(obj, listId, { title: 'nueva' });
    fake.before.list = async (p) => {
      if (p.tasklist !== listB) return;
      fake.before.list = null;
      await service.syncSpecificTask(userId, t._id);
    };
    await service.syncTasksFromGoogle(userId);
    expect(await stored(t)).toMatchObject({ estado: 'PENDIENTE', googleTasksSync: { enabled: true } });
    expect(fake.live(listId).map((x) => x.title)).toContain('nueva');
  });

  test('lista borrada en Google: conserva las tareas y reexporta las abiertas', async () => {
    const { listId, obj, g } = await setup();
    const g2 = fake.addTask(listId, { title: 'hecha', status: 'completed' }, 3);
    const abierta = await synced(obj, listId, g);
    const hecha = await synced(obj, listId, g2, { estado: 'COMPLETADA', completada: true });
    fake.lists.delete(listId);
    await sync();
    await sync();
    expect((await stored(abierta)).estado).toBe('PENDIENTE');
    expect((await stored(hecha)).estado).toBe('COMPLETADA');
    const [nueva] = [...fake.lists.keys()];
    expect(fake.live(nueva).map((t) => t.title)).toEqual(['x']);
  });
});

describe('no duplicar', () => {
  test.each([['push inmediato', true], ['solo cron', false]])(
    'cambiar de objetivo mueve la tarea en Google (%s)',
    async (_name, push) => {
      const { listId, obj, g } = await setup();
      const listB = fake.addList('B');
      const objB = await objetivo('B', listB);
      const t = await synced(obj, listId, g);
      await put(t, {
        objetivo: String(objB._id),
        googleTasksSync: { enabled: true, googleTaskId: g.id, googleTaskListId: listB, needsSync: true },
      });
      if (push) await service.syncSpecificTask(userId, t._id);
      await sync({ fullImport: true });
      expect(fake.live(listId)).toHaveLength(0);
      expect(fake.live(listB)).toHaveLength(1);
      const docs = await all();
      expect(docs).toHaveLength(1);
      expect(String(docs[0].objetivo)).toBe(String(objB._id));
    },
  );

  test('un 403 por límite de uso no crea otra copia', async () => {
    const { listId, obj, g } = await setup();
    const t = await synced(obj, listId, g);
    await put(t, { titulo: 'nuevo' });
    fake.before.patch = () => { fake.before.patch = null; throw httpError(403, 'userRateLimitExceeded'); };
    await expect(service.syncSpecificTask(userId, t._id)).rejects.toThrow();
    expect(fake.live(listId)).toHaveLength(1);
    await sync();
    expect(fake.live(listId).map((x) => x.title)).toEqual(['nuevo']);
  });

  test('editar y reenviar mientras se crea en Google no inserta dos', async () => {
    const { listId, obj } = await setup();
    fake.lists.get(listId).tasks.clear();
    const t = await synced(obj, listId, { title: 'nueva' });
    fake.before.insert = async () => {
      fake.before.insert = null;
      await put(t, { titulo: 'nueva 2', googleTasksSync: { enabled: true, googleTaskId: null, needsSync: true } });
      await service.syncSpecificTask(userId, t._id);
    };
    await service.syncSpecificTask(userId, t._id);
    expect(fake.live(listId).map((x) => x.title)).toEqual(['nueva 2']);
  });

  test('importar mientras se crea en Google no duplica en Foco', async () => {
    const { listId, obj } = await setup();
    fake.lists.get(listId).tasks.clear();
    const t = await synced(obj, listId, { title: 'nueva' });
    fake.before.insert = async () => {
      fake.before.insert = null;
      await service.syncTasksFromGoogle(userId);
    };
    await service.syncSpecificTask(userId, t._id);
    await sync();
    expect(await all()).toHaveLength(1);
    expect(fake.live(listId)).toHaveLength(1);
  });

  test('dos syncs simultáneas comparten la misma ejecución', async () => {
    const { listId } = await setup();
    fake.addTask(listId, { title: 'reciente' });
    const [a, b] = await Promise.all([sync(), sync()]);
    expect(a).toBe(b);
    expect(a.tareas.fromGoogle.errors).toEqual([]);
    expect(await all()).toHaveLength(1);
  });

  test('objetivos que compartían lista: cada tarea termina en la suya', async () => {
    const { listId, obj, g } = await setup();
    const objB = await objetivo('B', listId);
    const g2 = fake.addTask(listId, { title: 'de B', due: due(1) }, 3);
    await synced(obj, listId, g);
    const deB = await synced(objB, listId, g2);
    await sync();
    await sync({ fullImport: true });
    expect(await all()).toHaveLength(2);
    expect(String((await stored(deB)).objetivo)).toBe(String(objB._id));
    expect(fake.live(listId).map((x) => x.title)).toEqual(['x']);
  });
});

describe('no perder cambios de Google', () => {
  test('si falla una lista, lastSync no avanza y la próxima sync los trae', async () => {
    const { listId } = await setup();
    fake.addTask(listId, { title: 'reciente' });
    const before = (await Users.findById(userId)).googleTasksConfig.lastSync;
    fake.before.list = () => { throw httpError(400, 'boom'); };
    await sync();
    expect((await Users.findById(userId)).googleTasksConfig.lastSync).toEqual(before);
    fake.before.list = null;
    const r = await sync();
    expect(r.tareas.fromGoogle.created).toBe(1);
  });

  test('lastSync queda en el inicio del import, no en el final', async () => {
    await setup();
    let listedAt;
    fake.before.list = async () => {
      listedAt ??= Date.now();
      await new Promise((r) => { setTimeout(r, 5); });
    };
    await sync();
    const { lastSync } = (await Users.findById(userId)).googleTasksConfig;
    expect(lastSync.getTime()).toBeLessThanOrEqual(listedAt);
  });
});

describe('recurrentes: Google usa otro id en cada turno', () => {
  const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  const byday = (n) => BYDAY[inDays(n).getDay()];

  /** Serie semanal y la fila de Google de hace 6 días, ya completada y con id nuevo. */
  async function semanal({ dia = -6, historial }) {
    const { listId, obj } = await setup();
    const serie = await TareaSeries.create({
      titulo: 'Emails',
      usuario: userId,
      objetivo: obj._id,
      rrule: `FREQ=WEEKLY;INTERVAL=1;BYDAY=${byday(dia)}`,
      dtstart: inDays(dia - 70),
      activa: true,
      googleSerieKey: 'clave-de-un-turno-anterior',
      googleTasksSync: { enabled: true, googleTaskListId: listId },
    });
    const g = fake.addTask(listId, { title: 'Emails', due: due(-6), status: 'completed' }, 1);
    await synced(obj, listId, g, {
      completada: true,
      estado: 'COMPLETADA',
      fechaInicio: inDays(-6),
      fechaVencimiento: inDays(-6),
      googleDueHistory: historial.map(inDays),
    });
    return { listId, serie };
  }
  const proximos = async () => (await all()).filter((t) => t.titulo === 'Emails' && t.fechaInicio > inDays(0));

  test('al completar un turno en Google aparece el siguiente, una sola vez', async () => {
    const { serie } = await semanal({ historial: [-27, -20, -13, -6] });
    await sync({ fullImport: false });
    await sync({ fullImport: false });
    const [next, ...otros] = await proximos();
    expect(otros).toHaveLength(0);
    expect(Tareas.formatGoogleDueDateOnly(next.fechaInicio)).toBe(due(1));
    expect(String(next.serieId)).toBe(String(serie._id));
  });

  test('si Google movió el día, la serie lo sigue', async () => {
    const { serie } = await semanal({ dia: -7, historial: [-27, -20, -13, -6] });
    await sync({ fullImport: false });
    expect((await TareaSeries.findById(serie._id)).rrule).toContain(`BYDAY=${byday(-6)}`);
    expect(Tareas.formatGoogleDueDateOnly((await proximos())[0].fechaInicio)).toBe(due(1));
  });

  test('una mensual mal guardada como semanal no inventa turnos', async () => {
    await semanal({ historial: [-62, -34, -6] });
    await sync({ fullImport: false });
    expect(await proximos()).toHaveLength(0);
  });

  test('cuando Google expone el turno que Foco ya creó, es el mismo', async () => {
    const { listId } = await semanal({ historial: [-20, -13, -6] });
    await sync({ fullImport: false });
    const g = fake.addTask(listId, { title: 'Emails', due: due(1) });
    await sync({ fullImport: false });
    const rows = await proximos();
    expect(rows).toHaveLength(1);
    expect(rows[0].googleTasksSync.googleTaskId).toBe(g.id);
  });

  test.each([4, 9])('una atrasada movida en Google (a %i días) no deja una copia en su día', async (destino) => {
    const { listId, obj } = await setup();
    const serie = await TareaSeries.create({
      titulo: 'Mail', usuario: userId, objetivo: obj._id, activa: true,
      rrule: `FREQ=WEEKLY;INTERVAL=1;BYDAY=${byday(-3)}`, dtstart: inDays(-73),
      googleTasksSync: { enabled: true, googleTaskListId: listId },
    });
    const turno = (n) => ({ serieId: serie._id, fechaInicio: inDays(n), fechaVencimiento: inDays(n) });
    await Tareas.create({ titulo: 'Mail', usuario: userId, objetivo: obj._id, ...turno(-10) });
    const g = fake.addTask(listId, { title: 'Mail', due: due(-3) }, 1);
    const fila = await synced(obj, listId, g, turno(-3));
    Object.assign(g, { due: due(destino), updated: new Date().toISOString() });
    await sync({ fullImport: false });
    await ensureOpenRecurringPeriods(userId);
    const rows = (await all()).filter((t) => t.titulo === 'Mail');
    expect(Tareas.formatGoogleDueDateOnly((await stored(fila)).fechaInicio)).toBe(due(destino));
    expect(rows.map((t) => Tareas.formatGoogleDueDateOnly(t.fechaInicio)).sort()).toEqual([due(-10), due(destino)].sort());
  });
});
