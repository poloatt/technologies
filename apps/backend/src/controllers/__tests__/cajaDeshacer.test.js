/** Deshacer en Caja contra los controladores reales y una base en memoria. */
import { jest } from '@jest/globals';
import http from 'node:http';
import axios from 'axios';
import express from 'express';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { buildUndoAction, matchCajaWrite } from '@caja/undo/cajaUndoPlan.js';
import {
  CajaUndoError, installCajaUndoRecorder, isRetryableUndoError, revertCajaAction,
} from '@caja/undo/cajaUndoClient.js';
import {
  Contactos, Contratos, Cuentas, Habitaciones, Inquilinos, Inventarios, Monedas, Propiedades, Transacciones, Users,
} from '../../models/index.js';
import { contactosController } from '../contactosController.js';
import { contratosController } from '../contratosController.js';
import { cuentasController } from '../cuentasController.js';
import { habitacionesController } from '../habitacionesController.js';
import { inquilinosController } from '../inquilinosController.js';
import { inventariosController } from '../inventariosController.js';
import { monedasController } from '../monedasController.js';
import { propiedadesController } from '../propiedadesController.js';
import { transaccionesController } from '../transaccionesController.js';
import { transaccionRecurrenteController } from '../transaccionRecurrenteController.js';

jest.setTimeout(20000);

let mongo; let server; let client; let usuario; let moneda; let cuenta; let propiedad;
let acciones = [];
let alias = new Map();

const deshacer = () => revertCajaAction(client, acciones.shift(), alias);
const crudo = (Model, id) => Model.collection.findOne({ _id: new mongoose.Types.ObjectId(String(id)) });
const idDe = (res) => String(res.data._id || res.data.id);

beforeAll(async () => {
  ['log', 'error', 'warn'].forEach((nivel) => jest.spyOn(console, nivel).mockImplementation(() => {}));
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  const user = await Users.create({ nombre: 'Prueba', email: 'prueba@example.com', password: 'x' });
  usuario = user._id;

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.user = { id: String(usuario), _id: usuario }; next(); });
  Object.entries({
    contactos: contactosController,
    contratos: contratosController,
    cuentas: cuentasController,
    habitaciones: habitacionesController,
    inquilinos: inquilinosController,
    inventarios: inventariosController,
    monedas: monedasController,
    propiedades: propiedadesController,
    transacciones: transaccionesController,
    transaccionesrecurrentes: transaccionRecurrenteController,
  }).forEach(([ruta, c]) => {
    const r = express.Router();
    if (ruta === 'transacciones') {
      r.get('/by-cuenta/:cuentaId', (q, s) => c.getByCuenta(q, s));
      r.patch('/:id/estado', (q, s) => c.updateEstado(q, s));
    }
    if (ruta === 'monedas') r.patch('/:id/toggle-active', (q, s) => c.toggleActive(q, s));
    r.post('/', (q, s) => c.create(q, s));
    r.get('/:id', (q, s) => c.getById(q, s));
    r.put('/:id', (q, s) => c.update(q, s));
    r.delete('/:id', (q, s) => c.delete(q, s));
    app.use(`/api/${ruta}`, r);
  });
  server = http.createServer(app);
  await new Promise((ok) => { server.listen(0, '127.0.0.1', ok); });
  client = axios.create({ baseURL: `http://127.0.0.1:${server.address().port}`, timeout: 4000 });
  client.interceptors.response.use(undefined, (error) => {
    error.message = `${error.message} ${JSON.stringify(error.response?.data)}`;
    throw error;
  });
  installCajaUndoRecorder(client, (a) => acciones.unshift(JSON.parse(JSON.stringify(a))));
});
afterAll(async () => {
  await new Promise((ok) => { server.close(ok); });
  await mongoose.disconnect();
  await mongo.stop();
});
beforeEach(async () => {
  await Promise.all([Contactos, Contratos, Cuentas, Habitaciones, Inquilinos, Inventarios, Monedas, Propiedades, Transacciones]
    .map((M) => M.collection.deleteMany({})));
  moneda = idDe(await client.post('/api/monedas', { codigo: 'ARS', nombre: 'Peso', simbolo: '$' }));
  cuenta = idDe(await client.post('/api/cuentas', { nombre: 'Banco', numero: '1', tipo: 'EFECTIVO', moneda }));
  propiedad = idDe(await client.post('/api/propiedades', {
    alias: 'Depto', descripcion: 'd', direccion: 'Calle 1', ciudad: 'CABA', tipo: 'DEPARTAMENTO', metrosCuadrados: 40, cuenta, moneda,
  }));
  acciones = [];
  alias = new Map();
});

const nuevoMovimiento = () => client.post('/api/transacciones', {
  descripcion: 'Café', monto: 100, tipo: 'EGRESO', categoria: 'Comida y Mercado', cuenta, fecha: '2026-03-02T12:00:00.000Z', estado: 'PAGADO',
});

test('movimiento: deshace crear, editar, cambiar estado y eliminar', async () => {
  const id = idDe(await nuevoMovimiento());
  await client.put(`/api/transacciones/${id}`, { monto: 250, descripcion: 'Cena' });
  await client.patch(`/api/transacciones/${id}/estado`, { estado: 'PENDIENTE' });
  await client.delete(`/api/transacciones/${id}`);
  expect(acciones.map((a) => a.type)).toEqual(['DELETE', 'UPDATE', 'UPDATE', 'CREATE']);

  await deshacer();
  const nuevo = await Transacciones.collection.findOne({});
  expect(nuevo).toMatchObject({ descripcion: 'Cena', monto: 250, estado: 'PENDIENTE' });
  await deshacer();
  expect((await crudo(Transacciones, nuevo._id)).estado).toBe('COMPLETADA');
  await deshacer();
  expect(await crudo(Transacciones, nuevo._id)).toMatchObject({ descripcion: 'Café', monto: 100 });
  await deshacer();
  expect(await Transacciones.collection.countDocuments()).toBe(0);
  expect(acciones).toHaveLength(0);
});

test('movimiento sincronizado: la categoría vuelve a la anterior', async () => {
  const { insertedId } = await Transacciones.collection.insertOne({
    usuario, cuenta: new mongoose.Types.ObjectId(cuenta), moneda: new mongoose.Types.ObjectId(moneda),
    descripcion: 'Super', monto: 10, tipo: 'EGRESO', categoria: 'Otro', estado: 'COMPLETADA', fecha: new Date(), origen: { tipo: 'MERCADOPAGO' },
  });
  await client.put(`/api/transacciones/${insertedId}`, { categoria: 'Comida y Mercado' });
  await deshacer();
  expect((await crudo(Transacciones, insertedId)).categoria).toBe('Otro');
});

test('cuenta y moneda eliminadas vuelven con el mismo id', async () => {
  await client.delete(`/api/cuentas/${cuenta}`);
  await deshacer();
  expect(await crudo(Cuentas, cuenta)).toMatchObject({ nombre: 'Banco', tipo: 'EFECTIVO' });
  await client.delete(`/api/monedas/${moneda}`);
  await deshacer();
  expect(await crudo(Monedas, moneda)).toMatchObject({ codigo: 'ARS', simbolo: '$' });
});

test('cuenta: deshace editar, y no quita una cuenta nueva que ya tiene movimientos', async () => {
  await client.put(`/api/cuentas/${cuenta}`, { nombre: 'Otro', moneda });
  await deshacer();
  expect((await crudo(Cuentas, cuenta)).nombre).toBe('Banco');

  cuenta = idDe(await client.post('/api/cuentas', { nombre: 'Nueva', numero: '2', tipo: 'EFECTIVO', moneda }));
  const [crear] = acciones;
  await nuevoMovimiento();
  await expect(revertCajaAction(client, crear, alias)).rejects.toThrow(CajaUndoError);
  expect(await crudo(Cuentas, cuenta)).not.toBeNull();
});

test('moneda: deshace activar o desactivar', async () => {
  await client.patch(`/api/monedas/${moneda}/toggle-active`);
  expect((await crudo(Monedas, moneda)).activa).toBe(false);
  await deshacer();
  expect((await crudo(Monedas, moneda)).activa).toBe(true);
});

test('contacto: deshace editar; eliminar y aplicar reglas no se ofrecen', async () => {
  const id = idDe(await client.post('/api/contactos', { nombre: 'Juana', tipo: 'PERSONA' }));
  const antes = await crudo(Contactos, id);
  acciones = [];
  await client.put(`/api/contactos/${id}`, { nombre: 'Juana Paz', categoriaDefault: 'Comida y Mercado' });
  await deshacer();
  const despues = await crudo(Contactos, id);
  expect(despues).toMatchObject({ nombre: 'Juana', categoriaDefault: null });
  expect(despues.identificadores.aliases).toEqual(antes.identificadores.aliases);
  await client.put(`/api/contactos/${id}`, { categoriaDefault: 'Comida y Mercado', aplicarRetroactivo: true });
  await client.delete(`/api/contactos/${id}`);
  expect(acciones).toHaveLength(0);
});

test('propiedad, habitación e inquilino: deshace editar y eliminar', async () => {
  await client.put(`/api/propiedades/${propiedad}`, { _id: propiedad, alias: 'Casa', metrosCuadrados: 90, cuenta: null });
  await deshacer();
  expect(await crudo(Propiedades, propiedad)).toMatchObject({ alias: 'Depto', metrosCuadrados: 40 });
  expect(String((await crudo(Propiedades, propiedad)).cuenta)).toBe(cuenta);

  const hab = idDe(await client.post('/api/habitaciones', { propiedadId: propiedad, tipo: 'OTRO', nombrePersonalizado: 'Altillo' }));
  await client.put(`/api/habitaciones/${hab}`, { propiedadId: propiedad, tipo: 'COCINA' });
  await deshacer();
  expect(await crudo(Habitaciones, hab)).toMatchObject({ tipo: 'OTRO', nombrePersonalizado: 'Altillo' });
  await client.delete(`/api/habitaciones/${hab}`);
  await deshacer();
  expect(String((await crudo(Habitaciones, hab)).propiedad)).toBe(propiedad);

  const inq = idDe(await client.post('/api/inquilinos', {
    nombre: 'Ana', apellido: 'Gil', email: 'ana@example.com', telefono: '1', dni: '2', nacionalidad: 'AR', ocupacion: 'x', propiedad,
  }));
  await client.put(`/api/inquilinos/${inq}`, { nombre: 'Eva' });
  await deshacer();
  expect((await crudo(Inquilinos, inq)).nombre).toBe('Ana');
  await client.delete(`/api/inquilinos/${inq}`);
  await deshacer();
  expect(String((await crudo(Inquilinos, inq)).propiedad)).toBe(propiedad);

  await client.delete(`/api/propiedades/${propiedad}`);
  await deshacer();
  expect((await crudo(Propiedades, propiedad)).alias).toBe('Depto');
});

test('contrato: al deshacer se conservan las cuotas pagadas', async () => {
  const inq = idDe(await client.post('/api/inquilinos', {
    nombre: 'Ana', apellido: 'Gil', email: 'ana@example.com', telefono: '1', dni: '2', nacionalidad: 'AR', ocupacion: 'x', propiedad,
  }));
  const id = idDe(await client.post('/api/contratos', {
    propiedad, inquilino: [inq], cuenta, tipoContrato: 'ALQUILER', fechaInicio: '2026-01-10', fechaFin: '2026-03-10', precioTotal: 300,
  }));
  const { cuotasMensuales } = (await client.get(`/api/contratos/${id}`)).data;
  cuotasMensuales[0].estado = 'PAGADO';
  await client.put(`/api/contratos/${id}`, { cuotasMensuales });
  await client.put(`/api/contratos/${id}`, { precioTotal: 900 });
  expect((await crudo(Contratos, id)).cuotasMensuales[0].estado).toBe('PENDIENTE');

  await deshacer();
  let doc = await crudo(Contratos, id);
  expect(doc.precioTotal).toBe(300);
  expect(doc.cuotasMensuales.map((c) => c.estado)).toEqual(['PAGADO', 'PENDIENTE', 'PENDIENTE']);

  await client.delete(`/api/contratos/${id}`);
  await deshacer();
  doc = await crudo(Contratos, id);
  expect(doc.cuotasMensuales.map((c) => c.estado)).toEqual(['PAGADO', 'PENDIENTE', 'PENDIENTE']);
  await deshacer();
  expect((await crudo(Contratos, id)).cuotasMensuales[0].estado).toBe('PENDIENTE');
});

test('inventario: deshace editar y eliminar', async () => {
  const hab = idDe(await client.post('/api/habitaciones', { propiedadId: propiedad, tipo: 'COCINA' }));
  const id = idDe(await client.post('/api/inventarios', { nombre: 'Silla', cantidad: 2, propiedadId: propiedad, habitacionId: hab }));
  await client.put(`/api/inventarios/${id}`, { cantidad: 5 });
  await deshacer();
  expect((await crudo(Inventarios, id)).cantidad).toBe(2);
  await client.delete(`/api/inventarios/${id}`);
  await deshacer();
  expect(await crudo(Inventarios, id)).toMatchObject({ nombre: 'Silla', cantidad: 2 });
  expect(String((await crudo(Inventarios, id)).propiedad)).toBe(propiedad);
  expect(String((await crudo(Inventarios, id)).habitacion)).toBe(hab);
});

test('inventario: cambiar de propiedad se guarda, se valida y se deshace', async () => {
  const otra = idDe(await client.post('/api/propiedades', {
    alias: 'Casa', descripcion: 'd', direccion: 'Calle 2', ciudad: 'CABA', tipo: 'CASA', metrosCuadrados: 90, cuenta, moneda,
  }));
  const hab = idDe(await client.post('/api/habitaciones', { propiedadId: propiedad, tipo: 'COCINA' }));
  const habOtra = idDe(await client.post('/api/habitaciones', { propiedadId: otra, tipo: 'COCINA' }));
  const id = idDe(await client.post('/api/inventarios', { nombre: 'Mesa', cantidad: 1, propiedadId: propiedad, habitacionId: hab }));
  const ubicacion = async () => {
    const doc = await crudo(Inventarios, id);
    return [doc.propiedad, doc.habitacion].map((v) => (v ? String(v) : null));
  };

  await client.put(`/api/inventarios/${id}`, { propiedadId: otra, habitacionId: habOtra });
  expect(await ubicacion()).toEqual([otra, habOtra]);
  await deshacer();
  expect(await ubicacion()).toEqual([propiedad, hab]);

  await expect(client.put(`/api/inventarios/${id}`, { propiedadId: otra, habitacionId: hab })).rejects.toThrow('400');
  expect(await ubicacion()).toEqual([propiedad, hab]);
  await client.put(`/api/inventarios/${id}`, { propiedadId: '', habitacionId: '' });
  expect(await ubicacion()).toEqual([null, null]);
  await deshacer();
  expect(await ubicacion()).toEqual([propiedad, hab]);

  await client.delete(`/api/propiedades/${propiedad}`);
  expect(await ubicacion()).toEqual([propiedad, hab]);
  await client.put(`/api/inventarios/${id}`, { cantidad: 3, propiedadId: propiedad, habitacionId: hab });
  expect((await crudo(Inventarios, id)).cantidad).toBe(3);
  await client.put(`/api/inventarios/${id}`, { cantidad: 4 });
  expect(await ubicacion()).toEqual([propiedad, hab]);
});

test('recurrente: deshace pausar', async () => {
  const Modelo = mongoose.model('TransaccionRecurrente');
  const { insertedId } = await Modelo.collection.insertOne({ usuario, descripcion: 'Luz', tipo: 'EGRESO', frecuencia: 'MENSUAL', diaDelMes: 5, estado: 'ACTIVO', monto: 5 });
  await client.put(`/api/transaccionesrecurrentes/${insertedId}`, { estado: 'PAUSADO' });
  await deshacer();
  expect((await crudo(Modelo, insertedId)).estado).toBe('ACTIVO');
});

test('guardar sin cambios, fallar o usar otras rutas no deja nada para deshacer', async () => {
  await client.put(`/api/propiedades/${propiedad}`, { alias: 'Depto', metrosCuadrados: '40' });
  await expect(client.post('/api/transacciones', { cuenta, monto: 1 })).rejects.toThrow();
  expect(acciones).toHaveLength(0);
  expect(matchCajaWrite({ method: 'put', url: '/api/monedas/reorder' })).toBeNull();
  expect(matchCajaWrite({ method: 'post', url: '/api/contactos/64b000000000000000000000/merge' })).toBeNull();
  expect(matchCajaWrite({ method: 'get', url: '/api/cuentas' })).toBeNull();
  expect(matchCajaWrite({ method: 'post', url: '/api/constructor' })).toBeNull();
});

test('no ofrece recrear una cuenta de Mercado Pago ni reintenta rechazos', () => {
  const write = { resource: 'cuentas', type: 'DELETE', id: 'a', body: {} };
  expect(buildUndoAction({ write, original: { id: 'a', tipo: 'MERCADO_PAGO' } })).toBeNull();
  expect(isRetryableUndoError({ response: { status: 400 } })).toBe(false);
  expect(isRetryableUndoError(new Error('red'))).toBe(true);
});
