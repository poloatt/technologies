/** Consulta rápida: trae solo lo que cambió en Google, sin duplicar ni pisar, y cuándo la pide la app. */
import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import {
  QUICK_SYNC_EVERY_MS, QUICK_SYNC_IDLE_MS, startGoogleQuickSync,
} from '../../../../foco/src/features/tasks/google/googleQuickSync.js';
import { Objetivos, Tareas, TareaSeries, Users } from '../../models/index.js';
import service from '../googleTasksService.js';

jest.setTimeout(60000);

describe('en Google', () => {
  const LISTS = ['L1', 'L2'];
  let mongo;
  let google;
  let usuario;
  let pedidas;
  let falla;

  const agregar = (id, body, list = 'L1') => {
    const g = { id, list, status: 'needsAction', due: '2030-01-07T00:00:00.000Z', updated: new Date().toISOString(), ...body };
    google.push(g);
    return g;
  };
  const cambiar = (g, body) => Object.assign(g, body, { updated: new Date().toISOString() });
  const api = {
    tasklists: { list: async () => ({ data: { items: [...LISTS, 'ajena'].map((id) => ({ id, title: id })) } }) },
    tasks: {
      list: async ({ tasklist, updatedMin, showDeleted }) => {
        pedidas.push({ tasklist, updatedMin });
        if (falla) throw Object.assign(new Error('caída'), { status: 400 });
        const items = google.filter((t) => t.list === tasklist
          && (showDeleted || !t.deleted) && (!updatedMin || t.updated >= updatedMin));
        return { data: { items: items.map(({ list, ...t }) => ({ ...t })) } };
      },
      get: async () => { throw Object.assign(new Error('Not Found'), { status: 404 }); },
    },
  };
  const rapida = () => { service.quickMinGapMs = 0; return service.quickImport(usuario); };
  const tareas = () => Tareas.find({ usuario }).lean();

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
    google = [];
    pedidas = [];
    falla = false;
    usuario = new mongoose.Types.ObjectId();
    await Users.collection.insertOne({
      _id: usuario,
      email: 'test@example.test',
      googleTasksConfig: { enabled: true, accessToken: 'x', lastSync: new Date(Date.now() - 600000) },
    });
    for (const id of LISTS) {
      await Objetivos.create({ nombre: id, usuario, googleTasksSync: { enabled: true, googleTaskListId: id } });
    }
  });

  test('una tarea nueva entra una sola vez, con una petición por lista', async () => {
    agregar('A', { title: 'Sprint' });
    expect(await rapida()).toEqual({ enabled: true, changed: 1 });
    expect(pedidas).toHaveLength(2);
    expect(pedidas.every((p) => p.updatedMin)).toBe(true);
    expect(await rapida()).toEqual({ enabled: true, changed: 0 });
    expect(pedidas[2].updatedMin > pedidas[0].updatedMin).toBe(true);
    const [t, ...otras] = await tareas();
    expect(otras).toHaveLength(0);
    expect(t).toMatchObject({ titulo: 'Sprint', estado: 'PENDIENTE' });
  });

  test('completar y cambiar de día en Google se ven; lo pendiente de enviar en Foco no se pisa', async () => {
    const a = agregar('A', { title: 'A' });
    const b = agregar('B', { title: 'B' });
    const c = agregar('C', { title: 'C' });
    await rapida();
    await Tareas.updateOne({ titulo: 'C' }, { $set: { descripcion: 'mía', 'googleTasksSync.needsSync': true, 'googleTasksSync.syncStatus': 'pending' } });
    cambiar(a, { status: 'completed' });
    cambiar(b, { due: '2030-01-09T00:00:00.000Z' });
    cambiar(c, { notes: 'de Google' });
    expect((await rapida()).changed).toBe(2);
    const por = Object.fromEntries((await tareas()).map((t) => [t.titulo, t]));
    expect(por.A.estado).toBe('COMPLETADA');
    expect(por.B.fechaInicio.getDate()).toBe(9);
    expect(por.C).toMatchObject({ descripcion: 'mía', googleTasksSync: { needsSync: true } });
  });

  test('borrada en Google se quita; movida de lista se conserva', async () => {
    const a = agregar('A', { title: 'A' });
    const b = agregar('B', { title: 'B' });
    const c = agregar('C', { title: 'C' });
    await rapida();
    cambiar(a, { deleted: true });
    cambiar(b, { deleted: true });
    agregar('B', { title: 'B' }, 'L2');
    cambiar(c, { deleted: true });
    agregar('C', { title: 'C' }, 'ajena');
    expect((await rapida()).changed).toBeGreaterThan(0);
    const docs = await tareas();
    expect(docs).toHaveLength(3);
    const por = Object.fromEntries(docs.map((t) => [t.titulo, t]));
    expect(por.A.estado).toBe('CANCELADA');
    expect(por.C.estado).toBe('PENDIENTE');
    expect(por.B).toMatchObject({ estado: 'PENDIENTE', googleTasksSync: { googleTaskId: 'B', googleTaskListId: 'L2' } });
    expect((await rapida()).changed).toBe(0);
  });

  test('a la vez que la completa no duplica ni pierde un borrado', async () => {
    const a = agregar('A', { title: 'A' });
    await rapida();
    cambiar(a, { deleted: true });
    agregar('N', { title: 'N' });
    service.runningSyncs.set(String(usuario), Promise.resolve());
    await Promise.all([rapida(), service.syncTasksFromGoogle(usuario, { fullImport: false })]);
    service.runningSyncs.delete(String(usuario));
    await rapida();
    const docs = await tareas();
    expect(docs.filter((t) => t.titulo === 'N')).toHaveLength(1);
    expect(docs.find((t) => t.titulo === 'A').estado).toBe('CANCELADA');
  });

  test('si falla no pierde el cambio, y pestañas simultáneas hacen una sola consulta', async () => {
    agregar('A', { title: 'A' });
    falla = true;
    await expect(rapida()).rejects.toThrow('caída');
    falla = false;
    pedidas = [];
    await Promise.all([rapida(), rapida()]);
    expect(pedidas).toHaveLength(2);
    expect(await tareas()).toHaveLength(1);
    service.quickMinGapMs = 20000;
    expect(await service.quickImport(usuario)).toEqual({ enabled: true, changed: 0 });
    expect(pedidas).toHaveLength(2);
  });

  test('sin Google conectado o solo hacia Google, no pregunta', async () => {
    await Users.updateOne({ _id: usuario }, { $set: { 'googleTasksConfig.syncDirection': 'to_google' } });
    expect(await rapida()).toEqual({ enabled: false, changed: 0 });
    expect(pedidas).toHaveLength(0);
  });
});

describe('en la app', () => {
  let doc;
  let request;
  let onChange;
  let stop;
  const pasar = (ms) => jest.advanceTimersByTimeAsync(ms);
  const evento = (name) => doc.dispatchEvent(new Event(name));
  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['nextTick'] });
    doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
    request = jest.fn(async () => ({ ok: true, enabled: true, changed: 0 }));
    onChange = jest.fn();
    stop = startGoogleQuickSync({ request, onChange, doc });
  });
  afterEach(() => { stop(); jest.useRealTimers(); });

  test('pregunta al abrir y mientras se usa; sin uso u oculta, se detiene', async () => {
    await pasar(0);
    expect(request).toHaveBeenCalledTimes(1);
    await pasar(QUICK_SYNC_EVERY_MS);
    expect(request).toHaveBeenCalledTimes(2);
    await pasar(QUICK_SYNC_IDLE_MS * 4);
    const enReposo = request.mock.calls.length;
    await pasar(QUICK_SYNC_IDLE_MS * 4);
    expect(request).toHaveBeenCalledTimes(enReposo);
    evento('pointerdown');
    await pasar(0);
    expect(request).toHaveBeenCalledTimes(enReposo + 1);
    doc.visibilityState = 'hidden';
    evento('visibilitychange');
    await pasar(QUICK_SYNC_EVERY_MS * 3);
    expect(request).toHaveBeenCalledTimes(enReposo + 1);
    doc.visibilityState = 'visible';
    evento('visibilitychange');
    await pasar(0);
    expect(request).toHaveBeenCalledTimes(enReposo + 2);
  });

  test('recarga la lista solo si llegó algo', async () => {
    await pasar(0);
    expect(onChange).not.toHaveBeenCalled();
    request.mockResolvedValue({ ok: true, enabled: true, changed: 2 });
    await pasar(QUICK_SYNC_EVERY_MS);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  test('si falla espera cada vez más, aunque se toque la pantalla', async () => {
    request.mockRejectedValue(new Error('x'));
    await pasar(0);
    await pasar(QUICK_SYNC_EVERY_MS);
    expect(request).toHaveBeenCalledTimes(1);
    evento('pointerdown');
    await pasar(QUICK_SYNC_EVERY_MS);
    expect(request).toHaveBeenCalledTimes(2);
  });

  test('sin Google conectado no vuelve a preguntar', async () => {
    request.mockResolvedValue({ ok: true, enabled: false, changed: 0 });
    await pasar(0);
    evento('pointerdown');
    await pasar(QUICK_SYNC_EVERY_MS * 2);
    expect(request).toHaveBeenCalledTimes(1);
  });
});
