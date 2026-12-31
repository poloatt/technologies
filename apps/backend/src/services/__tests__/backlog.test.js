/** Backlog: tareas sin fecha. En Google es siempre la misma tarea, con o sin `due`. */
import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { getBacklogTasks, getTasksForToday, getUpcomingRanges } from '@shared/utils/agendaRules.js';
import { normalizeTaskList } from '@shared/utils/taskListUtils.js';
import { planTaskDrop } from '@foco/features/tasks/utils/taskDrop.js';
import { moveTaskToBacklog, moveTaskToDay } from '@foco/features/tasks/utils/taskScheduleMove.js';
import { buildTareaPayload } from '../../../../foco/src/features/tasks/form/buildTareaPayload.js';
import { buildGoogleSerieKey } from '../../utils/recurrenceUtils.js';
import { Objetivos, Tareas, TareaSeries, Users } from '../../models/index.js';
import { getTareasForAgendaRange, getTareasForListRange } from '../../utils/tareasAgendaUtils.js';
import { tareasController } from '../../controllers/tareasController.js';
import { ensureOpenRecurringPeriods, materializeVirtualOccurrence } from '../googleTasksRecurrenceService.js';
import service from '../googleTasksService.js';

jest.setTimeout(60000);

const DAY = 86400000;
const LIST = 'L1';
let mongo;
let google;
let usuario;
let objetivo;

const dia = (n, h = 12, m = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  d.setHours(h, m, 0, 0);
  return d;
};
const due = (n) => Tareas.formatGoogleDueDateOnly(dia(n));
const json = (doc) => JSON.parse(JSON.stringify(doc));
const stored = (t) => Tareas.collection.findOne({ _id: t._id });
const notFound = () => Object.assign(new Error('Not Found'), { status: 404 });
/** Un cambio hecho en Google, posterior a la última sync. */
const enGoogle = (g, cambios) => Object.assign(g, cambios, { updated: new Date(Date.now() + 1000).toISOString() });
const sync = async () => {
  const r = await service.fullSyncWithUser(await Users.findById(usuario), { fullImport: true });
  expect(r.tareas.fromGoogle.errors).toEqual([]);
  expect(r.tareas.toGoogle.errors).toEqual([]);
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
    // Como Google: `null` quita el campo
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
function agregar(body) {
  const t = { id: `T${google.size + 1}`, status: 'needsAction', ...body, updated: new Date(Date.now() - 1000).toISOString() };
  Object.keys(t).forEach((k) => { if (t[k] === null) delete t[k]; });
  google.set(t.id, t);
  return t;
}

/** Petición a la API tal como la hace la app. */
async function call(method, { id, body }) {
  const res = { code: 200, status(c) { this.code = c; return this; }, json(d) { this.body = d; return this; } };
  await tareasController[method]({ params: { id: String(id) }, body: json(body), user: { id: String(usuario) } }, res);
  expect(res.code).toBeLessThan(300);
  return res.body;
}
const put = (t, body) => call('update', { id: t._id, body });
const lista = async () => normalizeTaskList(json(
  await getTareasForListRange(usuario, dia(-7), dia(90), { includeBacklog: true }),
));
const backlog = async () => getBacklogTasks(await lista()).map((t) => t._id);

beforeAll(async () => {
  ['log', 'warn', 'error'].forEach((m) => jest.spyOn(console, m).mockImplementation(() => {}));
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { serverApi: { version: '1', strict: true, deprecationErrors: true } });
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
    googleTasksConfig: { enabled: true, syncDirection: 'bidirectional', lastSync: new Date(Date.now() - DAY) },
  });
  objetivo = await Objetivos.create({
    nombre: 'A', usuario, googleTasksSync: { enabled: true, googleTaskListId: LIST },
  });
});

/** Una tarea de Google ya importada. */
async function importada(body) {
  const g = agregar({ title: 'x', ...body });
  await sync();
  const [t, ...otras] = await Tareas.find({ usuario });
  expect(otras).toHaveLength(0);
  return { g, t };
}
async function esperaUnaSola(t, g) {
  expect([...google.keys()]).toEqual([g.id]);
  const docs = await Tareas.find({ usuario });
  expect(docs.map((d) => String(d._id))).toEqual([String(t._id)]);
  expect(docs[0].googleTasksSync.googleTaskId).toBe(g.id);
}

describe('sync con Google', () => {
  test('del día al backlog y de vuelta: siempre la misma tarea', async () => {
    const { g, t } = await importada({ due: due(1) });
    await put(t, moveTaskToBacklog(json(t)));
    await service.syncSpecificTask(usuario, t._id);
    expect(g.due).toBeUndefined();
    await sync();
    await sync();
    await esperaUnaSola(t, g);
    expect(await backlog()).toEqual([String(t._id)]);

    await put(t, moveTaskToDay(json(await stored(t)), dia(5, 0)));
    await service.syncSpecificTask(usuario, t._id);
    expect(g.due).toBe(due(5));
    await sync();
    await esperaUnaSola(t, g);
    expect(await backlog()).toEqual([]);
    expect(due(5)).toBe(Tareas.formatGoogleDueDateOnly((await stored(t)).fechaInicio));
  });

  test('arrastrada del backlog a «Luego» y a hoy: Google recibe cada día y la hora vieja no vuelve', async () => {
    const { g, t } = await importada({});
    const soltar = async (target, now) => {
      const { changes } = planTaskDrop(json(await stored(t)), target, now);
      await put(t, changes);
      await service.syncSpecificTask(usuario, t._id);
      await sync();
    };
    const semanaProxima = getUpcomingRanges(new Date()).find(({ key }) => key === 'semanaProxima');
    await soltar(semanaProxima);
    expect(g.due).toBe(Tareas.formatGoogleDueDateOnly((await stored(t)).fechaInicio));
    expect(new Date(g.due).getUTCDay()).toBe(1);

    // Con horario a las 10, y hoy ya son las 11
    const inicio = new Date((await stored(t)).fechaInicio);
    inicio.setHours(10, 0, 0, 0);
    await put(t, buildTareaPayload(
      { ...json(await stored(t)), fechaInicio: inicio, fechaFin: new Date(inicio.getTime() + 1800000), fechaVencimiento: new Date(inicio.getTime() + 1800000) },
      { editingTarea: json(await stored(t)) },
    ));
    await sync();
    expect(g.notes).toMatch('Horario Attadia');
    await soltar({ key: 'dia', desde: dia(0), hasta: dia(0) }, dia(0, 11));
    expect(g.due).toBe(due(0));
    expect(g.notes || '').not.toMatch('Horario Attadia');
    const { fechaInicio, fechaFin, googleTasksSync } = await stored(t);
    expect([fechaInicio.getHours(), fechaFin, googleTasksSync.hasTimedSchedule]).toEqual([12, null, false]);
    await esperaUnaSola(t, g);
  });

  test('sin envío inmediato, la sync periódica no deshace el cambio', async () => {
    const { g, t } = await importada({ due: due(1) });
    // Google más reciente que lo último conocido: aun así manda lo que se decidió en Foco
    await put(t, moveTaskToBacklog(json(t)));
    enGoogle(g, { title: 'x' });
    await sync();
    expect(g.due).toBeUndefined();
    expect(await backlog()).toEqual([String(t._id)]);

    await put(t, moveTaskToDay(json(await stored(t)), dia(3, 0)));
    enGoogle(g, { title: 'x' });
    await sync();
    expect(g.due).toBe(due(3));
    await esperaUnaSola(t, g);
  });

  test('quitar o poner la fecha en Google la mueve en Foco', async () => {
    const { g, t } = await importada({ due: due(1) });
    delete g.due;
    enGoogle(g, {});
    await sync();
    expect(await backlog()).toEqual([String(t._id)]);
    enGoogle(g, { due: due(2) });
    await sync();
    expect(await backlog()).toEqual([]);
    expect(Tareas.formatGoogleDueDateOnly((await stored(t)).fechaVencimiento)).toBe(due(2));
    await esperaUnaSola(t, g);
  });

  test('una tarea nueva de Google llega sin hora: Google no la envía', async () => {
    const { t } = await importada({ due: due(3) });
    const { fechaInicio, googleTasksSync } = await stored(t);
    expect(Tareas.formatGoogleDueDateOnly(fechaInicio)).toBe(due(3));
    expect([fechaInicio.getHours(), fechaInicio.getMinutes(), fechaInicio.getSeconds()]).toEqual([12, 0, 0]);
    expect(googleTasksSync.hasTimedSchedule).not.toBe(true);
  });

  describe('una serie con la regla mal deducida', () => {
    /** Turno de hoy de una serie «cada 2 semanas»; Google la mostró `cada` días. */
    async function turno(cada, extra) {
      const { g, t } = await importada({ title: 'Fotos', due: due(0) });
      const serie = await TareaSeries.create({
        titulo: 'Fotos', usuario, objetivo: objetivo._id, rrule: 'FREQ=WEEKLY;INTERVAL=2', dtstart: dia(0),
        googleSerieKey: buildGoogleSerieKey(LIST, 'Fotos', g.id), googleTasksSync: { googleTaskListId: LIST }, ...extra,
      });
      await Tareas.collection.updateOne({ _id: t._id }, { $set: { serieId: serie._id } });
      await Promise.all([1, 2].map((n) => Tareas.create({
        titulo: 'Fotos', usuario, objetivo: objetivo._id, estado: 'CANCELADA', fechaInicio: dia(-n * cada),
        googleDueHistory: [dia(-n * cada)], googleTasksSync: { enabled: false, syncStatus: 'unlinked' },
      })));
      enGoogle(g, { status: 'completed', completed: new Date().toISOString(), notes: 'Recurrencia:\nRRULE:FREQ=WEEKLY;INTERVAL=2' });
      await sync();
      await sync();
      const abiertas = await Tareas.find({ usuario, estado: 'PENDIENTE' });
      return { serie: await TareaSeries.findById(serie._id), dias: abiertas.map((a) => Tareas.formatGoogleDueDateOnly(a.fechaInicio)) };
    }

    test('el turno siguiente sigue el historial de Google, y la serie no se apaga', async () => {
      const { serie, dias } = await turno(7);
      expect(dias).toEqual([due(7)]);
      expect(serie.activa).toBe(true);
    });

    test('si el usuario confirmó la regla, manda la suya', async () => {
      const { serie, dias } = await turno(7, { reglaConfirmada: true });
      expect(dias).toEqual([due(14)]);
      expect(serie).toMatchObject({ activa: true, rrule: 'FREQ=WEEKLY;INTERVAL=2' });
    });
  });

  test('sincronizar una tarea del backlog no reactiva su serie detenida', async () => {
    const { g, t } = await importada({ title: 'Terapia' });
    const serie = await TareaSeries.create({
      titulo: 'Terapia', usuario, objetivo: objetivo._id, rrule: 'FREQ=WEEKLY;INTERVAL=1;BYDAY=MO', dtstart: dia(-7), googleSerieKey: 'k', activa: false,
    });
    await Tareas.collection.updateOne({ _id: t._id }, { $set: { serieId: serie._id } });
    enGoogle(g, { title: 'Terapia', notes: 'cambio' });
    await sync();
    expect((await TareaSeries.findById(serie._id)).activa).toBe(false);
    // Con fecha vuelve a ser un turno
    enGoogle(g, { due: due(2) });
    await sync();
    expect((await TareaSeries.findById(serie._id)).activa).toBe(true);
  });

  test('una tarea de Google sin fecha se importa al backlog', async () => {
    const { t } = await importada({});
    expect(await stored(t)).toMatchObject({ fechaInicio: null, estado: 'PENDIENTE' });
    expect(await backlog()).toEqual([String(t._id)]);
  });

  test('con horario: el viejo no reaparece ni la devuelve al calendario', async () => {
    const { g, t } = await importada({ due: due(1) });
    await put(t, buildTareaPayload({
      ...json(t), fechaInicio: dia(1, 9), fechaFin: dia(1, 10), fechaVencimiento: dia(1, 10),
    }, { editingTarea: json(t) }));
    await service.syncSpecificTask(usuario, t._id);
    expect(g.notes).toContain('Horario Attadia');
    await put(t, moveTaskToBacklog(json(await stored(t))));
    await service.syncSpecificTask(usuario, t._id);
    await sync();
    expect(g.notes || '').not.toContain('Horario Attadia');
    expect(await stored(t)).toMatchObject({
      fechaInicio: null, fechaFin: null, fechaVencimiento: null, googleTasksSync: { hasTimedSchedule: false },
    });
  });

  test('completada en Google o en Foco sale del backlog', async () => {
    const { g, t } = await importada({});
    enGoogle(g, { status: 'completed' });
    await sync();
    expect(await stored(t)).toMatchObject({ estado: 'COMPLETADA' });
    expect(await backlog()).toEqual([]);
  });
});

describe('turno local de una recurrente de Google', () => {
  const rrule = 'FREQ=DAILY;INTERVAL=1';
  const nuevaSerie = () => TareaSeries.create({
    titulo: 'TAD', usuario, objetivo: objetivo._id, rrule, dtstart: dia(-20), activa: true,
    googleTasksSync: { enabled: true, googleTaskListId: LIST, exportInstances: false },
  });
  const turno = (serie, n, googleTasksSync) => Tareas.create({
    titulo: 'TAD', usuario, objetivo: objetivo._id, serieId: serie._id,
    fechaInicio: dia(n), fechaVencimiento: dia(n),
    googleTasksSync: { enabled: false, syncStatus: 'synced', needsSync: false, localOccurrence: true, googleTaskListId: LIST, ...googleTasksSync },
  });

  test.each([['el backlog', null], ['otro día', 4]])('vencido y enviado a %s: cambia la fila que Google ya tenía', async (_, n) => {
    // La fila abierta quedó atrasada y cuelga de otra copia de la misma serie
    const g = agregar({ title: 'TAD', due: due(-9) });
    const vieja = await turno(await nuevaSerie(), -9, { googleTaskId: g.id });
    const t = await turno(await nuevaSerie(), -2);
    const body = n === null ? moveTaskToBacklog(json(t)) : moveTaskToDay(json(t), dia(n, 0));
    await put(t, body);
    expect((await stored(t)).googleTasksSync).toMatchObject({ enabled: true, needsSync: true });
    await sync();
    await sync();
    expect([...google.keys()]).toEqual([g.id]);
    expect(g.due).toBe(n === null ? undefined : due(n));
    expect((await stored(t)).googleTasksSync.googleTaskId).toBe(g.id);
    expect((await stored(vieja)).googleTasksSync.googleTaskId).toBeNull();
    expect((await backlog()).includes(String(t._id))).toBe(n === null);
  });

  test.each([['el backlog', null], ['el mismo día', 2]])('dos turnos atrasados enviados a %s no crean otra fila', async (_, n) => {
    const g = agregar({ title: 'TAD', due: due(-9) });
    const serie = await nuevaSerie();
    await turno(serie, -9, { googleTaskId: g.id });
    const turnos = [await turno(serie, -3), await turno(serie, -2)];
    for (const t of turnos) {
      await put(t, n === null ? moveTaskToBacklog(json(t)) : moveTaskToDay(json(t), dia(n, 0)));
      await service.syncSpecificTask(usuario, t._id);
    }
    await sync();
    await sync();
    expect([...google.keys()]).toEqual([g.id]);
    expect(g.due).toBe(n === null ? undefined : due(n));
    expect(await Tareas.countDocuments({ 'googleTasksSync.googleTaskId': g.id })).toBe(1);
    // En Foco siguen las dos donde se dejaron
    for (const t of turnos) {
      const { fechaInicio } = await stored(t);
      expect(fechaInicio && Tareas.formatGoogleDueDateOnly(fechaInicio)).toBe(n === null ? null : due(n));
    }
  });

  test('un turno futuro o uno que no cambia de día no se envía', async () => {
    const serie = await nuevaSerie();
    const futuro = await turno(serie, 3);
    await put(futuro, moveTaskToDay(json(futuro), dia(5, 0)));
    const vencido = await turno(serie, -2);
    await put(vencido, { prioridad: 'ALTA' });
    for (const t of [futuro, vencido]) expect((await stored(t)).googleTasksSync.enabled).toBe(false);
  });
});

describe('en Foco', () => {
  test('crear y editar sin fecha no le pone una', async () => {
    const form = { titulo: 'Idea', objetivo: String(objetivo._id), fechaInicio: null, tipo: 'TAREA', googleTasksSync: { enabled: true } };
    const creada = await call('create', { body: buildTareaPayload(form) });
    expect(creada).toMatchObject({ fechaInicio: null, fechaVencimiento: null });
    await put(creada, buildTareaPayload({ ...json(creada), titulo: 'Idea 2' }, { editingTarea: json(creada) }));
    expect(await stored(creada)).toMatchObject({ titulo: 'Idea 2', fechaInicio: null, fechaVencimiento: null });
    await sync();
    expect([...google.values()].map((g) => [g.title, g.due])).toEqual([['Idea 2', undefined]]);
  });

  test('solo se ve en el backlog: ni hoy ni en el calendario', async () => {
    const t = await Tareas.create({ titulo: 'x', usuario, fechaInicio: null });
    expect(getTasksForToday(await lista()).pendientes).toEqual([]);
    expect(await backlog()).toEqual([String(t._id)]);
    expect(await getTareasForAgendaRange(usuario, dia(-7), dia(90))).toEqual([]);
    expect(await getTareasForListRange(usuario, dia(-7), dia(90))).toEqual([]);
  });

  test('un turno de una serie va al backlog sin reaparecer en su día ni detenerla', async () => {
    const serie = await TareaSeries.create({
      titulo: 'Diaria', usuario, objetivo: objetivo._id, rrule: 'FREQ=DAILY;INTERVAL=1', dtstart: dia(-3), activa: true,
    });
    const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const turno = await materializeVirtualOccurrence(usuario, `virtual:${serie._id}:${key(dia(-1))}`);
    // Fila antigua, sin clave: la toma al salir de su día
    await Tareas.collection.updateOne({ _id: turno._id }, { $unset: { serieOcurrencia: '' } });
    await put(turno, moveTaskToBacklog(json(turno)));
    expect((await stored(turno)).serieOcurrencia).toBe(`${serie._id}|${key(dia(-1))}`);
    await ensureOpenRecurringPeriods(usuario);
    await ensureOpenRecurringPeriods(usuario);
    const rows = await Tareas.find({ usuario, _id: { $ne: turno._id } });
    expect(rows.map((t) => key(t.fechaInicio))).toEqual([key(dia(0))]);
    const vistas = await lista();
    expect(getBacklogTasks(vistas).map((t) => t._id)).toEqual([String(turno._id)]);
    expect(vistas.filter((t) => t.fechaInicio && key(new Date(t.fechaInicio)) === key(dia(-1)))).toEqual([]);
  });
});
