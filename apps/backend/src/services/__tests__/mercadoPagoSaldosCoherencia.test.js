import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Cuentas, Monedas, Transacciones, COLORES_MONEDA } from '../../models/index.js';
import { transaccionesController } from '../../controllers/transaccionesController.js';
import {
  calcularSaldosMercadoPago,
  clasificarMovimientoEconomicoMp,
  rendimientosDelPeriodo,
  variacionDelPeriodo,
} from '../mercadoPagoUtils.js';

const ARS = 'ars';
const fila = (kind, tipo, total, id = {}) => ({
  _id: { kind, tipo, moneda: ARS, flujo: false, ...id }, total, usd: 0, face: 0,
});
const opts = { monedaPesosId: ARS };

describe('inversión rescatada con ganancia', () => {
  const rows = [
    fila('INVESTMENT_IN', 'EGRESO', 1000, { enPeriodo: false }),
    fila('INVESTMENT_OUT', 'INGRESO', 1060, { enPeriodo: true }),
  ];

  it('lo invertido queda en cero y el excedente es rendimiento', () => {
    const s = calcularSaldosMercadoPago(rows, opts);
    expect(s.invertido).toBe(0);
    expect(s.rendimientos).toBe(60);
    expect(s.dineroEnCuenta).toBe(60);
  });

  it('un rescate de un aporte anterior al período solo rinde la ganancia, no el capital', () => {
    expect(rendimientosDelPeriodo(rows, opts)).toBe(60);
  });

  it('sin aportes registrados no inventa una ganancia', () => {
    const s = calcularSaldosMercadoPago([rows[1]], opts);
    expect(s.invertido).toBe(-1060);
    expect(s.rendimientos).toBe(0);
  });
});

it('pesos por dólares del período: ventas menos compras, sin lo anterior', () => {
  const rows = [
    fila('FX_SELL', 'INGRESO', 500, { enPeriodo: false }),
    fila('FX_SELL', 'INGRESO', 300, { enPeriodo: true }),
    fila('FX_BUY', 'EGRESO', 100, { enPeriodo: true }),
  ];
  expect(variacionDelPeriodo(rows, 'pesosPorDolares', opts)).toBe(200);
});

describe('pagos recurrentes', () => {
  const pago = (transactionType) => clasificarMovimientoEconomicoMp({
    operationType: 'recurring_payment', transactionType, netAmount: -100, transaction_amount: 100, description: 'Uber',
  }).movementKind;
  it('se clasifican como pago', () => expect(pago('SETTLEMENT')).toBe('PAYMENT'));
  it('su devolución no', () => expect(pago('REFUND')).not.toBe('PAYMENT'));
});

describe('mismo número en todas las pantallas', () => {
  let mongo; let usuario; let cuenta; let ars;
  const call = async (fn, req) => {
    let body; let status = 200;
    const res = { status(c) { status = c; return res; }, json(b) { body = b; return res; } };
    await transaccionesController[fn]({ user: { id: String(usuario) }, query: {}, params: {}, ...req }, res);
    expect({ status, body }).toMatchObject({ status: 200 });
    return body;
  };
  const mov = (kind, tipo, monto, montoNeto, n) => ({
    descripcion: kind, monto, montoNeto, tipo, estado: 'COMPLETADA', usuario, cuenta: cuenta._id, moneda: ars._id,
    fecha: new Date('2026-05-10T15:00:00Z'), categoria: 'Otro',
    comisiones: { total: monto - montoNeto },
    origen: { tipo: 'MERCADOPAGO_PAGO', transaccionId: `t${n}`, metadata: { movementKind: kind } },
  });

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri());
    usuario = new mongoose.Types.ObjectId();
    ars = await Monedas.create({ codigo: 'ARS', nombre: 'Peso', simbolo: '$', color: COLORES_MONEDA.CELESTE_ARGENTINA, activa: true });
    cuenta = (await Cuentas.collection.insertOne({ nombre: 'MP', tipo: 'MERCADO_PAGO', usuario, moneda: ars._id, activo: true }));
    cuenta = { _id: cuenta.insertedId };
    await Transacciones.collection.insertMany([
      mov('PAYMENT', 'INGRESO', 1000, 950, 1), // cobro: la comisión sí la paga la cuenta
      mov('PAYMENT', 'EGRESO', 200, 190, 2), // compra: la comisión la paga el comercio
      mov('RESERVE_LOCK', 'EGRESO', 300, 300, 3),
      mov('RESERVE_PAYMENT', 'EGRESO', 100, 96, 4),
    ]);
  });
  afterAll(async () => { await mongoose.disconnect(); await mongo?.stop(); });

  const periodo = () => ({ cuenta: String(cuenta._id), fechaInicio: '2026-01-01', fechaFin: '2026-12-31' });

  it('un gasto descuenta su monto completo y un cobro acredita el neto', async () => {
    const s = await call('getSaldos', { query: periodo() });
    expect(s.dineroEnCuenta).toBe(950 - 200 - 300);
    expect(s.reservado).toBe(300 - 100);
  });

  it('el total cargado de un préstamo suma interés a la deuda, sin tocar la plata que entró', async () => {
    const doc = mov('P2P_TRANSFER', 'INGRESO', 300, 300, 40);
    doc.origen.metadata.externalReference = 'loan-9';
    const { insertedId } = await Transacciones.collection.insertOne(doc);
    try {
      const antes = await call('getSaldos', { query: periodo() });
      expect(antes.prestamos).toBe(-300);
      await call('setPrestamoTotal', { params: { id: String(insertedId) }, body: { total: 390 } });
      const s = await call('getSaldos', { query: periodo() });
      expect(s.prestamosDetalle[0]).toMatchObject({ capital: 300, interes: 90, pendiente: 390 });
      expect(s.dineroEnCuenta).toBe(antes.dineroEnCuenta);
      await call('setPrestamoTotal', { params: { id: String(insertedId) }, body: { total: null } });
      expect((await call('getSaldos', { query: periodo() })).prestamos).toBe(-300);

      const rechazo = async (usuarioId, total) => {
        let code = 200;
        const res = { status(c) { code = c; return res; }, json() { return res; } };
        await transaccionesController.setPrestamoTotal({ user: { id: String(usuarioId) }, params: { id: String(insertedId) }, body: { total } }, res);
        return code;
      };
      expect(await rechazo(usuario, 299)).toBe(400);
      expect(await rechazo(new mongoose.Types.ObjectId(), 390)).toBe(404);
    } finally {
      await Transacciones.collection.deleteOne({ _id: insertedId });
    }
  });

  it('el flujo del período usa los mismos montos que los saldos', async () => {
    const [s, stats] = await Promise.all([
      call('getSaldos', { query: periodo() }), call('getStats', { query: periodo() }),
    ]);
    const { balance } = stats.porMoneda[0];
    expect(balance).toBe(950 - 200 - 100);
    // Sin saldo previo ni dólares: el flujo es todo lo que hay, repartido entre cuenta y reserva.
    expect(s.dineroEnCuenta + s.reservado).toBe(balance);
  });

  it('rendimiento sin origen: de la cuenta antes de la primera reserva, de la reserva después', async () => {
    const rinde = (monto, fecha, n, descripcion = 'MercadoPago - Rendimiento') => ({
      ...mov('INVESTMENT_YIELD', 'INGRESO', monto, monto, n), descripcion, fecha: new Date(fecha),
    });
    const antes = await call('getSaldos', { query: periodo() });
    const { insertedIds } = await Transacciones.collection.insertMany([
      rinde(7, '2026-05-01T12:00:00Z', 10),
      rinde(5, '2026-05-20T12:00:00Z', 11),
      rinde(3, '2026-05-21T12:00:00Z', 12, 'Rendimiento de tu dinero'),
    ]);
    try {
      const s = await call('getSaldos', { query: periodo() });
      expect(s.dineroEnCuenta - antes.dineroEnCuenta).toBe(7 + 3);
      expect(s.reservado - antes.reservado).toBe(5);
      expect(s.rendimientosPeriodo).toBe(15);

      const query = { ...periodo(), ledger: 'inversiones', limit: 50 };
      const [reserva, todo, stats] = await Promise.all([
        call('getAll', { query: { ...query, yieldSide: 'reserva' } }),
        call('getAll', { query }),
        call('getStats', { query: { ...query, yieldSide: 'reserva' } }),
      ]);
      const lados = (r) => r.docs.filter((d) => d.ladoRendimiento).map((d) => [d.monto, d.ladoRendimiento]);
      expect(lados(reserva)).toEqual([[5, 'reserva']]);
      expect(lados(todo)).toEqual([[3, 'cuenta'], [5, 'reserva'], [7, 'cuenta']]);
      expect(stats.porMoneda[0].rendimientosReserva).toBe(5);
    } finally {
      await Transacciones.collection.deleteMany({ _id: { $in: Object.values(insertedIds) } });
    }
  });

  it('al vaciar la reserva, lo que sobra y lo que rinde después es de la cuenta', async () => {
    const en = (kind, tipo, monto, fecha, n) => ({ ...mov(kind, tipo, monto, monto, n), descripcion: 'MercadoPago', fecha: new Date(fecha) });
    const antes = await call('getSaldos', { query: periodo() }); // reserva abierta con 200
    const { insertedIds } = await Transacciones.collection.insertMany([
      en('INVESTMENT_YIELD', 'INGRESO', 12, '2026-06-01T12:00:00Z', 50),
      en('RESERVE_RELEASE', 'INGRESO', 210, '2026-06-10T12:00:00Z', 51), // se lleva 10 de los 12 de interés
      en('INVESTMENT_YIELD', 'INGRESO', 3, '2026-06-11T12:00:00Z', 52),
      en('RESERVE_LOCK', 'EGRESO', 40, '2026-07-01T12:00:00Z', 53),
      en('INVESTMENT_YIELD', 'INGRESO', 1, '2026-07-02T12:00:00Z', 54),
    ]);
    try {
      const al = (fechaFin) => call('getSaldos', { query: { ...periodo(), fechaFin } });
      const [abierta, vacia, nueva] = [await al('2026-06-05'), await al('2026-06-30'), await al('2026-12-31')];
      expect(abierta.reservado).toBe(212);
      expect([vacia.reservado, vacia.dineroEnCuenta]).toEqual([0, antes.dineroEnCuenta + 200 + 15]);
      expect([nueva.reservado, nueva.dineroEnCuenta]).toEqual([41, antes.dineroEnCuenta + 200 + 15 - 40]);
      expect(nueva.rendimientosPeriodo - antes.rendimientosPeriodo).toBe(16);
    } finally {
      await Transacciones.collection.deleteMany({ _id: { $in: Object.values(insertedIds) } });
    }
  });

  it('un pago con débito bancario o crédito es gasto pero no baja la cuenta', async () => {
    const con = (kind, monto, n, medio) => {
      const fila = mov(kind, 'EGRESO', monto, monto, n);
      Object.assign(fila.origen.metadata, medio);
      return fila;
    };
    const debin = { paymentMethodType: 'bank_transfer', paymentMethodId: 'debin_transfer' };
    const [antes, statsAntes] = await Promise.all([
      call('getSaldos', { query: periodo() }), call('getStats', { query: periodo() }),
    ]);
    const { insertedIds } = await Transacciones.collection.insertMany([
      con('PAYMENT', 40, 20, debin),
      con('PAYMENT', 30, 21, { paymentMethodType: 'credit_card', paymentMethodId: 'visa' }),
      con('PAYMENT', 11, 22, { paymentMethodType: 'account_money', paymentMethodId: 'account_money' }),
      con('EXTERNAL_TRANSFER', 9, 23, debin), // salida al banco: sí baja la cuenta
    ]);
    try {
      const [s, stats] = await Promise.all([
        call('getSaldos', { query: periodo() }), call('getStats', { query: periodo() }),
      ]);
      expect(s.dineroEnCuenta - antes.dineroEnCuenta).toBe(-(11 + 9));
      expect(stats.porMoneda[0].egresos - statsAntes.porMoneda[0].egresos).toBe(40 + 30 + 11 + 9);
    } finally {
      await Transacciones.collection.deleteMany({ _id: { $in: Object.values(insertedIds) } });
    }
  });

  it('Cuentas muestra el mismo dinero en cuenta que el hub', async () => {
    const [s, b] = await Promise.all([
      call('getSaldos', { query: periodo() }),
      call('getBalance', { params: { cuentaId: String(cuenta._id) }, query: { fechaFin: '2026-12-31' } }),
    ]);
    expect(b.balance).toBe(s.dineroEnCuenta);
  });
});
