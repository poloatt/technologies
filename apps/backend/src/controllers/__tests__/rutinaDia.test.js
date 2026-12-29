/** Registro por día: mirar no crea; marcar crea una sola vez y guarda la configuración tal cual. */
import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Rutinas, Users } from '../../models/index.js';
import { rutinasController } from '../rutinasController.js';

jest.setTimeout(60000);

let mongo;
let usuario;
const DAY = 24 * 60 * 60 * 1000;
const dia = (offset) => new Date(Date.now() + offset * DAY).toISOString().slice(0, 10);

async function llamar(metodo, fecha, body = {}) {
  const res = { code: 200, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  await rutinasController[metodo]({ params: { fecha }, body, user: { id: usuario.toString() } }, res);
  return res;
}
const guardado = (fecha) => Rutinas.collection.findOne({ usuario, fecha: new Date(`${fecha}T00:00:00.000Z`) });

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Rutinas.init();
  const user = await Users.create({
    nombre: 'Prueba',
    email: 'prueba@example.com',
    password: 'x',
    customHabits: {
      bodyCare: [{ id: 'bath', label: 'Ducha', activo: true, orden: 0 }, { id: 'teeth', label: 'Dientes', activo: true, orden: 1 }],
      lectura: [{ id: 'libro', label: 'Libro', activo: true, orden: 0 }],
    },
  });
  usuario = user._id;
  await Users.collection.updateOne({ _id: usuario }, {
    $set: {
      'preferences.customHabitSections': [{ id: 'lectura', label: 'Lectura' }],
      'preferences.rutinasConfig': {
        lectura: { libro: { tipo: 'SEMANAL', periodo: 'CADA_SEMANA', frecuencia: 3, activo: true, diasSemana: [1, 3], horarios: ['NOCHE'] } },
      },
    },
  });
});
afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});
beforeEach(() => Rutinas.deleteMany({}));

test('consultar un día sin registro devuelve null y no lo crea', async () => {
  const res = await llamar('getByDay', dia(-5));
  expect(res.body).toBeNull();
  expect(await Rutinas.countDocuments()).toBe(0);
});

test('varias marcas a la vez sobre un día nuevo crean un registro con todas', async () => {
  const respuestas = await Promise.all([
    llamar('upsertDay', dia(-3), { bodyCare: { bath: true } }),
    llamar('upsertDay', dia(-3), { bodyCare: { teeth: true } }),
    llamar('upsertDay', dia(-3), { lectura: { libro: { NOCHE: true } } }),
  ]);
  expect(respuestas.map((r) => r.code)).toEqual([200, 200, 200]);
  expect(await Rutinas.countDocuments()).toBe(1);
  const doc = await guardado(dia(-3));
  expect(doc.bodyCare).toMatchObject({ bath: true, teeth: true });
  expect(doc.lectura.libro).toEqual({ NOCHE: true });
});

test('la configuración se guarda como la definió el usuario, sin secciones basura', async () => {
  await llamar('upsertDay', dia(-2), { bodyCare: { bath: true } });
  const doc = await guardado(dia(-2));
  expect(doc.config.lectura.libro).toMatchObject({
    tipo: 'SEMANAL', periodo: 'CADA_SEMANA', frecuencia: 3, diasSemana: [1, 3], horarios: ['NOCHE'],
  });
  expect(Object.keys(doc.config).filter((k) => /^[$_]/.test(k) || ['errors', 'isNew', 'usuario'].includes(k))).toEqual([]);
  expect(Object.keys(doc.completitudPorSeccion || {}).filter((k) => /^[$_]/.test(k))).toEqual([]);
  expect(doc.completitud).toBeGreaterThan(0);
});

test('aplazar no se confunde con una sección de hábitos', async () => {
  const habitDeferrals = { bodyCare: { bath: { action: 'IGNORE' } } };
  await llamar('upsertDay', dia(-1), { habitDeferrals });
  await llamar('upsertDay', dia(-1), { bodyCare: { teeth: true } });
  const doc = await guardado(dia(-1));
  expect(doc.habitDeferrals).toEqual(habitDeferrals);
  expect(doc.config.habitDeferrals).toBeUndefined();
  expect(doc.completitudPorSeccion?.habitDeferrals).toBeUndefined();
});

test('no se registra un día futuro ni una fecha inválida', async () => {
  expect((await llamar('upsertDay', dia(3), { bodyCare: { bath: true } })).code).toBe(400);
  expect((await llamar('upsertDay', '2026-02-31')).code).toBe(400);
  expect((await llamar('getByDay', 'hoy')).code).toBe(400);
  expect(await Rutinas.countDocuments()).toBe(0);
});
