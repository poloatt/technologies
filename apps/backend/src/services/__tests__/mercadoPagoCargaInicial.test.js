import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { jest } from '@jest/globals';
import { BankConnection } from '../../models/BankConnection.js';
import { Cuentas } from '../../models/Cuentas.js';
import { Monedas } from '../../models/Monedas.js';
import { Transacciones } from '../../models/Transacciones.js';
import { BankSyncService } from '../bankSyncService.js';
import { avanzarCarga, cargasPorRetomar, esperaReintento, nuevaCargaInicial, resumenCarga } from '../mercadoPagoCargaInicial.js';
import { dailySyncSince, nextHistoryChunk } from '../mercadoPagoUtils.js';
import { buscarRepetidos, controlarCuenta } from '../mercadoPagoControl.js';
import { leerSaldos } from '../mercadoPagoAnclaService.js';
import { recalcularSaldoInicial, resolverSaldoInicial } from '../saldos/saldoInicialMercadoPago.js';
import { transaccionesController } from '../../controllers/transaccionesController.js';
import BankConnectionController from '../../controllers/bankConnectionController.js';

const HORA = 3600 * 1000;
let mongo;
let usuario;
let moneda;
let cuenta;
let conexion;
let reloj;

const ahora = () => new Date(reloj);
const recargar = () => BankConnection.findById(conexion._id);
const saldos = () => leerSaldos({ usuarioId: usuario, cuentaId: cuenta._id });
const calculados = () => Transacciones.find({ 'origen.metadata.source': 'saldo_inicial' }).lean();

function mov(id, fecha, tipo, monto, kind = 'PAYMENT', extra = {}) {
  return Transacciones.create({
    descripcion: id, monto, montoNeto: monto, fecha: new Date(fecha), tipo, categoria: 'Otro',
    estado: 'COMPLETADA', usuario, cuenta: cuenta._id, moneda: moneda._id,
    origen: {
      tipo: 'MERCADOPAGO_MOVIMIENTO', transaccionId: id,
      metadata: { movementKind: kind, isInternal: /^RESERVE/.test(kind), statsExclude: /^RESERVE/.test(kind), ...extra },
    },
  });
}

/** Sincronización de mentira: responde lo que indique `guion` y anota cada pedido. */
function servicio(guion) {
  const pedidos = [];
  return {
    pedidos,
    async sincronizarConexion(conn, { mode }) {
      pedidos.push(mode);
      const r = await guion(mode, pedidos.filter((m) => m === mode).length, conn);
      if (r?.historial) {
        conn.mercadopago = { ...(conn.mercadopago?.toObject?.() || {}), historial: r.historial };
        await conn.save();
      }
      return r;
    },
  };
}
const ok = { exito: true, detalles: { errores: [] } };
const tramo = (cubiertoHasta, extra = {}) => ({ ...ok, historial: { cubiertoHasta, completo: false, ...extra } });

beforeAll(async () => {
  ['log', 'warn', 'error'].forEach((m) => jest.spyOn(console, m).mockImplementation(() => {}));
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
});
afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});
beforeEach(async () => {
  await mongoose.connection.db.dropDatabase();
  reloj = new Date('2026-12-30T15:00:00Z').getTime();
  usuario = new mongoose.Types.ObjectId();
  moneda = await Monedas.create({ codigo: 'ARS', nombre: 'Peso', simbolo: '$', esGlobal: true });
  cuenta = await Cuentas.create({ nombre: 'MP', tipo: 'MERCADO_PAGO', moneda: moneda._id, usuario });
  conexion = await BankConnection.create({
    nombre: 'MP', tipo: 'MERCADOPAGO', usuario, cuenta: cuenta._id, estado: 'ACTIVA',
    credenciales: { accessToken: 'x', refreshToken: 'x', userId: '1' },
    cargaInicial: nuevaCargaInicial(ahora()),
  });
});

describe('carga completa', () => {
  it('trae lo reciente, recorre todo el historial y queda lista con el saldo inicial', async () => {
    await mov('gasto', '2024-03-01T15:00:00Z', 'EGRESO', 700);
    await mov('cobro', '2024-03-05T15:00:00Z', 'INGRESO', 1000);
    const service = servicio((mode, n) => (mode === 'rapido'
      ? ok
      : [tramo('2026-08-01'), tramo('2026-06-01'), tramo('2026-04-01', { completo: true })][n - 1]));
    expect(await avanzarCarga(conexion._id, { service, ahora })).toEqual({ estado: 'LISTA' });
    expect(service.pedidos).toEqual(['rapido', 'historial', 'historial', 'historial']);
    const c = await recargar();
    expect(c.cargaInicial.estado).toBe('LISTA');
    expect(c.cargaInicial.ejecutor).toBeUndefined();
    expect(c.cargaInicial.saldo).toMatchObject({ estado: 'ESTIMADO', inicial: 700 });
    expect((await saldos()).dineroEnCuenta).toBe(1000);
  });

  it('si el reporte no está, espera y después sigue desde donde quedó', async () => {
    let listo = false;
    const service = servicio((mode) => {
      if (mode === 'rapido') return ok;
      return listo ? tramo('2026-06-01', { completo: true }) : tramo('2026-08-01', { pendiente: true });
    });
    expect((await avanzarCarga(conexion._id, { service, ahora })).estado).toBe('ESPERANDO');
    expect((await recargar()).cargaInicial).toMatchObject({ estado: 'CARGANDO', fallos: 1 });
    expect(await cargasPorRetomar({ ahora: ahora() })).toEqual([]);
    reloj += 3 * 60 * 1000;
    expect((await cargasPorRetomar({ ahora: ahora() })).map(String)).toEqual([String(conexion._id)]);
    listo = true;
    expect((await avanzarCarga(conexion._id, { service, ahora })).estado).toBe('LISTA');
    expect(service.pedidos.filter((m) => m === 'rapido')).toHaveLength(1);
  });

  it('con el cupo agotado espera horas, no minutos', async () => {
    const service = servicio(() => ({ ...ok, detalles: { errores: [{ tipo: 'settlement_report', quotaExceeded: true }] } }));
    await avanzarCarga(conexion._id, { service, ahora });
    expect((await recargar()).cargaInicial.proximoIntento.getTime() - reloj).toBe(6 * HORA);
  });

  it('un error no la corta: espera cada vez más y avisa que está demorada', async () => {
    const service = servicio(() => { throw new Error('caída'); });
    for (let i = 0; i < 5; i += 1) {
      await avanzarCarga(conexion._id, { service, ahora });
      reloj += 6 * HORA;
    }
    expect(resumenCarga(await recargar())).toMatchObject({ estado: 'CARGANDO', demorada: true });
    expect(esperaReintento(1)).toBeLessThan(esperaReintento(2));
    expect(esperaReintento(40)).toBe(6 * HORA);
  });

  it('dos corridas a la vez no se pisan, y una cortada por un reinicio se retoma', async () => {
    let soltar;
    const service = servicio((mode) => (mode === 'rapido'
      ? new Promise((resolve) => { soltar = () => resolve(ok); })
      : tramo('2026-06-01', { completo: true })));
    const primera = avanzarCarga(conexion._id, { service, ahora });
    while (!soltar) await new Promise((r) => { setTimeout(r, 5); });
    expect(await avanzarCarga(conexion._id, { service, ahora })).toEqual({ estado: 'OCUPADA' });
    soltar();
    expect((await primera).estado).toBe('LISTA');

    await BankConnection.updateOne({ _id: conexion._id }, {
      $set: { 'cargaInicial.estado': 'CARGANDO', 'cargaInicial.ejecutor': 'muerto', 'cargaInicial.ejecutandoHasta': ahora() },
    });
    expect((await avanzarCarga(conexion._id, { service, ahora })).estado).toBe('LISTA');
  });

  it('volver a validar un tramo viejo no se toma como final del historial', async () => {
    const revision = { revision: { beginDate: '2026-10-01', endDate: '2026-11-01' }, completo: true };
    const service = servicio((mode, n) => (mode === 'rapido' ? ok
      : [tramo('2026-08-01', revision), tramo('2026-06-01'), { ...ok, historialCompleto: true, historial: { completo: true } }][n - 1]));
    expect((await avanzarCarga(conexion._id, { service, ahora })).estado).toBe('LISTA');
    expect(service.pedidos).toHaveLength(4);
  });

  it('una conexión anterior, sin carga automática, no se toca', async () => {
    await BankConnection.updateOne({ _id: conexion._id }, { $unset: { cargaInicial: '' } });
    const service = servicio(() => ok);
    expect(await avanzarCarga(conexion._id, { service, ahora })).toEqual({ estado: 'OCUPADA' });
    expect(service.pedidos).toEqual([]);
    expect((await saldos()).carga).toBeNull();
  });

  it('la sincronización diaria no compite con la carga', async () => {
    const service = new BankSyncService();
    service.sincronizarConMercadoPago = jest.fn(async () => ok);
    await service.sincronizarTodasLasConexiones();
    expect(service.sincronizarConMercadoPago).not.toHaveBeenCalled();
  });

  it('mientras carga, el total de cuentas no suma el saldo a medias', async () => {
    await mov('cobro', '2026-12-01T15:00:00Z', 'INGRESO', 1000);
    let body;
    const res = { status: () => res, json: (x) => { body = x; } };
    await transaccionesController.getSaldosTotales({ user: { id: String(usuario) }, query: {} }, res);
    expect(body.cargando).toBe(true);
    expect(body.porMoneda.every((m) => m.balance === 0)).toBe(true);
  });
});

it('el historial empieza donde arranca lo reciente, sin saltear horas', () => {
  for (const now of ['2026-12-30T02:59:00Z', '2026-12-30T03:00:00Z', '2026-12-30T23:48:00Z'].map((d) => new Date(d))) {
    const reciente = dailySyncSince(now).getTime();
    const fin = new Date(nextHistoryChunk({ targetSince: '2020-01-01', now }).endDate).getTime();
    expect(fin).toBeGreaterThanOrEqual(reciente);
    expect(fin - reciente).toBeLessThanOrEqual(24 * HORA);
  }
});

describe('saldo inicial', () => {
  const real = (dinero, reservado = null) => ({ dinero, reservado, en: ahora() });

  it('no cuenta como ingreso del período', async () => {
    await mov('gasto', '2026-12-10T15:00:00Z', 'EGRESO', 700);
    await recalcularSaldoInicial(await recargar());
    let stats;
    const res = { status: () => res, json: (x) => { stats = x; } };
    await transaccionesController.getStats(
      { user: { id: String(usuario) }, query: { fechaInicio: '2026-12-01', fechaFin: '2026-12-31', estado: 'PAGADO' } }, res);
    expect(JSON.stringify(stats)).toContain('700');
    expect(stats.porMoneda[0]).toMatchObject({ ingresos: 0, egresos: 700 });
    expect((await saldos()).dineroEnCuenta).toBe(0);
  });

  it('un pago informado segundos antes que la plata que lo cubrió no infla el saldo', async () => {
    await mov('pago', '2026-12-10T15:00:00Z', 'EGRESO', 700);
    await mov('cobro', '2026-12-10T15:00:05Z', 'INGRESO', 700);
    await recalcularSaldoInicial(await recargar());
    expect(await calculados()).toEqual([]);
  });

  it('si la persona tiene más, sube el saldo inicial hasta coincidir', async () => {
    await mov('gasto', '2026-12-10T15:00:00Z', 'EGRESO', 700);
    await mov('cobro', '2026-12-11T15:00:00Z', 'INGRESO', 1000);
    await recalcularSaldoInicial(await recargar());
    const saldo = await recalcularSaldoInicial(await recargar(), { real: real(1500) });
    expect(saldo).toMatchObject({ estado: 'CONFIRMADO', inicial: 1200 });
    expect((await saldos()).dineroEnCuenta).toBe(1500);
    expect(await calculados()).toHaveLength(1);
  });

  it('si tiene menos, no lo tapa: avisa cuánto falta y no cambia el saldo', async () => {
    await mov('cobro', '2026-12-11T15:00:00Z', 'INGRESO', 1000);
    const saldo = await recalcularSaldoInicial(await recargar(), { real: real(400) });
    expect(saldo).toMatchObject({ estado: 'REVISAR', diferencia: -600 });
    expect((await saldos()).dineroEnCuenta).toBe(1000);

    // Aparece la transferencia que faltaba: se resuelve solo.
    await mov('cbu', '2026-12-12T15:00:00Z', 'EGRESO', 600, 'EXTERNAL_TRANSFER');
    expect(await recalcularSaldoInicial(await recargar())).toMatchObject({ estado: 'CONFIRMADO', inicial: 0 });
    expect((await saldos()).dineroEnCuenta).toBe(400);
  });

  it('una reserva vieja que Mercado Pago ya no informa pasa a Reservado', async () => {
    await mov('cobro', '2026-12-11T15:00:00Z', 'INGRESO', 1000);
    await recalcularSaldoInicial(await recargar(), { real: real(300, 700) });
    const s = await saldos();
    expect([s.dineroEnCuenta, s.reservado]).toEqual([300, 700]);
    await recalcularSaldoInicial(await recargar(), { real: real(1000, 0) });
    const t = await saldos();
    expect([t.dineroEnCuenta, t.reservado]).toEqual([1000, 0]);
    expect(await calculados()).toEqual([]);
  });

  it('los intereses de una reserva no inflan el mínimo', async () => {
    await mov('cobro', '2026-01-01T15:00:00Z', 'INGRESO', 1000);
    await mov('guardo', '2026-01-02T15:00:00Z', 'EGRESO', 1000, 'RESERVE_LOCK');
    await mov('interes', '2026-01-03T15:00:00Z', 'INGRESO', 5, 'INVESTMENT_YIELD');
    await mov('gasto', '2026-01-04T15:00:00Z', 'EGRESO', 5);
    expect(await recalcularSaldoInicial(await recargar())).toMatchObject({ inicial: 0 });
  });

  it('sin movimientos no inventa nada', async () => {
    expect(await recalcularSaldoInicial(await recargar())).toMatchObject({ estado: 'ESTIMADO', inicial: 0 });
    expect(await calculados()).toEqual([]);
  });

  it('acepta una diferencia de hasta un centavo', () => {
    expect(resolverSaldoInicial({ dinero: 100, reservado: 0, minimo: 0 }, { dinero: 99.99 }).estado).toBe('CONFIRMADO');
  });
});

describe('PUT saldo-real', () => {
  const pedir = async (body, user = usuario) => {
    const out = { status: 200 };
    const res = { status: (s) => { out.status = s; return res; }, json: (b) => { out.body = b; return res; } };
    await new BankConnectionController().setSaldoRealMercadoPago(
      { params: { conexionId: String(conexion._id) }, user: { id: String(user) }, body }, res);
    return out;
  };

  beforeEach(async () => {
    await BankConnection.updateOne({ _id: conexion._id }, { $set: { 'cargaInicial.estado': 'LISTA' } });
    await mov('cobro', '2026-12-11T15:00:00Z', 'INGRESO', 1000);
  });

  it('confirma el saldo en pantalla y rechaza uno que ya cambió', async () => {
    expect((await pedir({ dinero: 900, confirma: true })).status).toBe(409);
    expect((await pedir({ dinero: 1000, confirma: true })).body.saldo.estado).toBe('CONFIRMADO');
  });

  it('valida el monto, el dueño y que la carga haya terminado', async () => {
    for (const dinero of [undefined, null, -1, '5', NaN]) expect((await pedir({ dinero })).status).toBe(400);
    expect((await pedir({ dinero: 1, reservado: -2 })).status).toBe(400);
    expect((await pedir({ dinero: 1000 }, new mongoose.Types.ObjectId())).status).toBe(404);
    await BankConnection.updateOne({ _id: conexion._id }, { $set: { 'cargaInicial.estado': 'CARGANDO' } });
    expect((await pedir({ dinero: 1000 })).status).toBe(409);
  });

  it('un movimiento que llega tarde corrige el saldo inicial en la sincronización siguiente', async () => {
    await pedir({ dinero: 1000, confirma: true });
    await mov('tardío', '2026-12-12T15:00:00Z', 'EGRESO', 250);
    const service = new BankSyncService();
    service.sincronizarConMercadoPago = async () => ok;
    await service.sincronizarConexion(await recargar(), { mode: 'rapido' });
    expect((await saldos()).dineroEnCuenta).toBe(1000);
    expect((await recargar()).cargaInicial.saldo.inicial).toBe(250);
  });
});

describe('control después de sincronizar', () => {
  const fila = (id, extra = {}) => ({
    tipo: 'EGRESO', monto: 361.57, moneda: 'ars', fecha: new Date('2026-12-10T15:00:00Z'),
    ...extra,
    origen: {
      tipo: 'MERCADOPAGO_MOVIMIENTO', transaccionId: id,
      metadata: { source: 'settlement_report', transactionType: 'SETTLEMENT', ...extra.metadata }, ...extra.origen,
    },
  });
  const pago = (id, extra = {}) => fila(id, {
    ...extra, origen: { tipo: 'MERCADOPAGO_PAGO', metadata: { paymentId: id, ...extra.metadata } },
  });
  const control = async () => (await controlarCuenta(conexion._id, { ahora: ahora() })).problemas;
  const quitarCarga = () => BankConnection.updateOne({ _id: conexion._id }, { $unset: { cargaInicial: '' } });
  const pedir = async (body, user = usuario) => {
    const out = { status: 200 };
    const res = { status: (s) => { out.status = s; return res; }, json: (b) => { out.body = b; return res; } };
    await new BankConnectionController().resolverControlMercadoPago(
      { params: { conexionId: String(conexion._id) }, user: { id: String(user) }, body }, res);
    return out;
  };

  it('encuentra el mismo pago con dos ids', () => {
    expect(buscarRepetidos([pago('1'), fila('000abc')]).map((p) => p.transaccionId)).toEqual(['000abc']);
  });

  it('no confunde compras iguales, movimientos ya unidos, transferencias ni otra moneda', () => {
    const otraHora = { fecha: new Date('2026-12-10T18:00:01Z') };
    for (const par of [
      [pago('1'), pago('2')],
      [fila('a'), fila('b')],
      [pago('1', { metadata: { source: 'settlement_enriched' } }), fila('b')],
      [pago('1', { metadata: { isInternal: true } }), fila('b')],
      [pago('1'), fila('b', { metadata: { transactionType: 'PAYOUTS' } })],
      [pago('1'), fila('b', { moneda: 'usd' })],
      [pago('1'), fila('b', { tipo: 'INGRESO' })],
      [pago('1'), fila('b', otraHora)],
    ]) expect(buscarRepetidos(par)).toEqual([]);
  });

  it('un pago solo puede tener una copia', () => {
    expect(buscarRepetidos([pago('1'), fila('a'), fila('b')])).toHaveLength(1);
  });

  it('avisa un cierre negativo viejo, pero no uno de los últimos dos días', async () => {
    await BankConnection.updateOne({ _id: conexion._id }, { $set: { 'cargaInicial.estado': 'LISTA' } });
    await mov('reciente', '2026-12-30T13:00:00Z', 'EGRESO', 300);
    expect(await control()).toEqual([]);
    await mov('viejo', '2026-12-10T15:00:00Z', 'EGRESO', 500);
    await mov('cobro', '2026-12-12T15:00:00Z', 'INGRESO', 900);
    expect(await control()).toMatchObject([{ tipo: 'NEGATIVO', saldo: 'Pesos', monto: -500 }]);
  });

  it('sin la historia completa no acusa negativos viejos', async () => {
    await quitarCarga();
    await mov('viejo', '2026-12-10T15:00:00Z', 'EGRESO', 500);
    expect(await control()).toEqual([]);
  });

  it('durante la primera carga no corre, y al terminar sí', async () => {
    expect(await controlarCuenta(conexion._id)).toBeNull();
    await avanzarCarga(conexion._id, { service: servicio((m) => (m === 'rapido' ? ok : tramo('2026-06-01', { completo: true }))), ahora });
    expect((await saldos()).control.problemas).toEqual([]);
  });

  it('quitar un repetido borra solo la copia y no vuelve en la próxima sincronización', async () => {
    await quitarCarga();
    await mov('1', '2026-12-10T15:00:00Z', 'EGRESO', 361.57, 'PAYMENT', { paymentId: '1' });
    await Transacciones.updateOne({ 'origen.transaccionId': '1' }, { $set: { 'origen.tipo': 'MERCADOPAGO_PAGO' } });
    await mov('000abc', '2026-12-10T15:20:00Z', 'EGRESO', 361.57, 'PAYMENT', { source: 'settlement_report', transactionType: 'SETTLEMENT' });
    const service = new BankSyncService();
    service.sincronizarConMercadoPago = async () => ok;
    await service.sincronizarConexion(await recargar(), { mode: 'rapido' });
    const [aviso] = (await saldos()).control.problemas;
    expect(aviso.clave).toBe('REPETIDO:000abc');

    expect((await pedir({ clave: aviso.clave, accion: 'quitar' }, new mongoose.Types.ObjectId())).status).toBe(404);
    expect((await pedir({ clave: aviso.clave, accion: 'borrar' })).status).toBe(400);
    expect((await pedir({ clave: { $ne: 1 }, accion: 'quitar' })).status).toBe(400);
    expect((await pedir({ clave: 'REPETIDO:1', accion: 'quitar' })).status).toBe(409);
    expect((await pedir({ clave: aviso.clave, accion: 'quitar' })).body.control.problemas).toEqual([]);
    expect((await Transacciones.find().lean()).map((t) => t.origen.transaccionId)).toEqual(['1']);

    const r = await service.procesarMovimientosReporte(
      [{ sourceId: '000abc', transactionType: 'SETTLEMENT', netAmount: -361.57, amount: -361.57, date: '2026-12-10T15:20:00Z' }],
      await recargar(), cuenta, '1');
    expect(r).toMatchObject({ nuevas: 0, omitidas: 1 });
  });

  it('quitar un repetido corrige el saldo inicial que se había estimado con él', async () => {
    await BankConnection.updateOne({ _id: conexion._id }, { $set: { 'cargaInicial.estado': 'LISTA' } });
    await mov('1', '2026-12-10T15:00:00Z', 'EGRESO', 100, 'PAYMENT', { paymentId: '1' });
    await Transacciones.updateOne({ 'origen.transaccionId': '1' }, { $set: { 'origen.tipo': 'MERCADOPAGO_PAGO' } });
    await mov('abc', '2026-12-10T15:20:00Z', 'EGRESO', 100, 'PAYMENT', { source: 'settlement_report' });
    expect((await recalcularSaldoInicial(await recargar())).inicial).toBe(200);
    await control();
    await pedir({ clave: 'REPETIDO:abc', accion: 'quitar' });
    expect((await recargar()).cargaInicial.saldo.inicial).toBe(100);
  });

  it('"está bien" no vuelve a avisar', async () => {
    await BankConnection.updateOne({ _id: conexion._id }, { $set: { 'cargaInicial.estado': 'LISTA' } });
    await mov('viejo', '2026-12-10T15:00:00Z', 'EGRESO', 500);
    const [aviso] = await control();
    expect((await pedir({ clave: aviso.clave, accion: 'quitar' })).status).toBe(409);
    expect((await pedir({ clave: aviso.clave, accion: 'descartar' })).status).toBe(200);
    expect(await control()).toEqual([]);
    expect(await Transacciones.countDocuments()).toBe(1);
  });
});
