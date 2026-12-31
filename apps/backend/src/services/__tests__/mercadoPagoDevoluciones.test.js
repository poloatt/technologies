import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Cuentas, Monedas, Transacciones, COLORES_MONEDA } from '../../models/index.js';
import { BankSyncService } from '../bankSyncService.js';
import { parseSettlementCsv } from '../mercadoPagoCsvParser.js';
import { aplicarDevoluciones, unirFilasMismoId } from '../saldos/devolucionesMercadoPago.js';

const HEAD = 'SOURCE_ID;TRANSACTION_TYPE;PAYMENT_METHOD_TYPE;TRANSACTION_AMOUNT;SETTLEMENT_NET_AMOUNT;TRANSACTION_CURRENCY;TRANSACTION_DATE;SETTLEMENT_DATE';
const fila = (id, tipo, n, { medio = 'available_money', liquidada = '2026-05-26' } = {}) =>
  `${id};${tipo};${medio};${n};${n};ARS;2026-05-25T18:43:00.000-03:00;${liquidada}`;
const leer = (...filas) => parseSettlementCsv([HEAD, ...filas].join('\n'));
const ID = '160199427899';

describe('devoluciones en el reporte', () => {
  it('junta el pago y su devolución sin importar el orden', () => {
    const a = [fila(ID, 'REFUND', 7442), fila(ID, 'SETTLEMENT', -19275)];
    for (const rows of [leer(...a), leer(...a.reverse())]) {
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ transactionType: 'SETTLEMENT', netAmount: -19275, devoluciones: [{ monto: 7442 }] });
    }
  });

  it('no toca pagos sin devolución ni retiros', () => {
    const rows = leer(fila('1', 'SETTLEMENT', -10), fila('2', 'PAYOUTS', -20));
    expect(rows.map((r) => [r.netAmount, r.devoluciones])).toEqual([[-10, undefined], [-20, undefined]]);
  });

  it('entre reportes solapados no la cuenta dos veces y conserva el pago', () => {
    const [completa] = leer(fila(ID, 'SETTLEMENT', -100), fila(ID, 'REFUND', 30));
    const [sinDevolver] = leer(fila(ID, 'SETTLEMENT', -100));
    const [suelta] = leer(fila(ID, 'REFUND', 30));
    for (const otra of [completa, sinDevolver, suelta]) {
      for (const u of [unirFilasMismoId(completa, otra), unirFilasMismoId(otra, completa)]) {
        expect([u.netAmount, u.devoluciones.length, Boolean(u.soloDevolucion)]).toEqual([-100, 1, false]);
      }
    }
  });

  it('un reclamo que se revierte no cuenta como devuelto', () => {
    expect(aplicarDevoluciones({ bruto: 100, neto: 100, signo: -1, devoluciones: [{ monto: 100 }, { monto: -100 }] }))
      .toEqual({ monto: 100, montoNeto: 100, devuelto: 0, cancelada: false });
  });
});

describe('guardar devoluciones', () => {
  let mongo; let cuenta; let conexion; const service = new BankSyncService();
  const sync = (...filas) => service.procesarMovimientosReporte(service.mergeMovimientosMp(leer(...filas)), conexion, cuenta, '1');
  const guardadas = async () => (await Transacciones.find({ cuenta: cuenta._id }).sort({ 'origen.transaccionId': 1 }).lean())
    .map((t) => [t.origen.transaccionId, t.tipo, t.estado, t.monto]);
  const saldo = async () => (await Transacciones.find({ estado: 'COMPLETADA' }).lean())
    .filter((t) => !(t.tipo === 'EGRESO' && t.origen.metadata.paymentMethodType === 'credit_card'))
    .reduce((a, t) => a + (t.tipo === 'INGRESO' ? t.montoNeto : -t.monto), 0);
  const previa = (extra, metadata) => Transacciones.create({
    descripcion: 'MercadoPago - Compra', monto: 100, montoNeto: 100, tipo: 'EGRESO', estado: 'COMPLETADA', categoria: 'Otro',
    fecha: new Date('2026-05-25T21:43:00Z'), usuario: conexion.usuario, cuenta: cuenta._id, moneda: cuenta.moneda, ...extra,
    origen: { tipo: 'MERCADOPAGO_PAGO', transaccionId: ID, metadata: { paymentId: Number(ID), movementKind: 'PAYMENT', ...metadata } },
  });
  const pago = (extra) => service.procesarPagosMercadoPago([{
    id: Number(ID), status: 'approved', operation_type: 'regular_payment', payment_type_id: 'account_money', payment_method_id: 'account_money',
    transaction_amount: 100, currency_id: 'ARS', date_created: '2026-05-25T18:43:00.000-03:00', payer: { id: 1 }, collector_id: 2, description: 'Compra', ...extra,
  }], conexion, cuenta, '1');

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri());
    const usuario = new mongoose.Types.ObjectId();
    const ars = await Monedas.create({ codigo: 'ARS', nombre: 'Peso', simbolo: '$', color: COLORES_MONEDA.CELESTE_ARGENTINA, activa: true });
    const { insertedId } = await Cuentas.collection.insertOne({ nombre: 'MP', tipo: 'MERCADO_PAGO', usuario, moneda: ars._id, activo: true });
    cuenta = await Cuentas.findById(insertedId);
    conexion = { _id: new mongoose.Types.ObjectId(), cuenta: insertedId, usuario };
  });
  afterEach(() => Transacciones.deleteMany({}));
  afterAll(async () => { await mongoose.disconnect(); await mongo?.stop(); });

  it('parcial: queda lo que costó, también al repetir', async () => {
    for (let i = 0; i < 2; i++) {
      await sync(fila(ID, 'REFUND', 30), fila(ID, 'SETTLEMENT', -100));
      expect(await guardadas()).toEqual([[ID, 'EGRESO', 'COMPLETADA', 70]]);
    }
  });

  it('total o reclamo ganado: se cancela y conserva el importe', async () => {
    await sync(fila(ID, 'DISPUTE', 100, { medio: '' }), fila(ID, 'SETTLEMENT', -100));
    expect(await guardadas()).toEqual([[ID, 'EGRESO', 'CANCELADA', 100]]);
  });

  it('corrige una fila guardada con el importe de la devolución', async () => {
    await previa({ monto: 30, montoNeto: 30 }, { movementKind: 'REFUND' });
    await sync(fila(ID, 'REFUND', 30), fila(ID, 'SETTLEMENT', -100));
    expect(await guardadas()).toEqual([[ID, 'EGRESO', 'COMPLETADA', 70]]);
  });

  it('usa lo que salió de la cuenta y no el precio de lista', async () => {
    await previa({ monto: 120, montoNeto: 120 });
    await sync(fila(ID, 'SETTLEMENT', -100));
    expect(await guardadas()).toEqual([[ID, 'EGRESO', 'COMPLETADA', 100]]);
  });

  it('cuenta los impuestos y cargos que trae REAL_AMOUNT', async () => {
    const conReal = (n, real) => parseSettlementCsv(`${HEAD};REAL_AMOUNT\n${fila(ID, 'SETTLEMENT', n).replace(`;${n};${n};`, `;${n};;`)};${real}`);
    expect(conReal(-3296.66, '-4366.98')[0]).toMatchObject({ amount: -3296.66, netAmount: -4366.98 });
    expect(conReal(-50, '')[0].netAmount).toBe(-50);
    await previa({ monto: 3296.66, montoNeto: 3296.66 });
    await service.procesarMovimientosReporte(conReal(-3296.66, '-4366.98'), conexion, cuenta, '1');
    expect(await guardadas()).toEqual([[ID, 'EGRESO', 'COMPLETADA', 4366.98]]);
  });

  it('suma al pago la percepción que viene en otra fila', async () => {
    for (const filas of [[-205, -92.25], [-92.25, -205]].map((x) => x.map((n) => fila(ID, n === -205 ? 'SETTLEMENT' : 'TAX_IIGG', n)))) {
      expect(leer(...filas).map((r) => [r.transactionType, r.netAmount])).toEqual([['SETTLEMENT', -297.25]]);
    }
    await previa({ monto: 205, montoNeto: 205 });
    await sync(fila(ID, 'SETTLEMENT', -205), fila(ID, 'TAX_IIGG', -92.25));
    expect(await guardadas()).toEqual([[ID, 'EGRESO', 'COMPLETADA', 297.25]]);
  });

  describe('misma operación con otro id en el reporte', () => {
    const casos = [
      ['cashback', 'Cashback', 'money_transfer', { payer: { id: 9 }, collector_id: 1 }, () => fila('151693002507', 'CASHBACK', 100)],
      ['facturación', 'Wallet API - Facturacion Pospaga', 'regular_payment', {}, () => fila('000atfhdxh', 'SETTLEMENT', -100)],
    ];
    it.each(casos)('%s: queda una sola, en cualquier orden', async (_, branch, operation_type, extra, delReporte) => {
      const elPago = () => pago({ operation_type, ...extra, point_of_interaction: { business_info: { branch } } });
      await elPago(); await sync(delReporte()); await elPago();
      expect((await guardadas()).map((g) => g[0])).toEqual([ID]);
      await Transacciones.deleteMany({});
      await sync(delReporte()); await elPago(); await sync(delReporte());
      expect(await guardadas()).toHaveLength(1);
    });

    it('otro importe es otra operación', async () => {
      await pago({ operation_type: 'money_transfer', payer: { id: 9 }, collector_id: 1, point_of_interaction: { business_info: { branch: 'Cashback' } } });
      await sync(fila('151693002507', 'CASHBACK', 101));
      expect(await guardadas()).toHaveLength(2);
    });
  });

  it('la sincronización de pagos no deshace lo devuelto', async () => {
    await sync(fila(ID, 'REFUND', 30), fila(ID, 'SETTLEMENT', -100));
    await pago();
    expect(await guardadas()).toEqual([[ID, 'EGRESO', 'COMPLETADA', 70]]);
    await sync(fila(ID, 'SETTLEMENT', -100), fila(ID, 'REFUND', 30), fila(ID, 'REFUND', 70, { liquidada: '2026-06-01' }));
    await pago({ status: 'charged_back' });
    expect(await guardadas()).toEqual([[ID, 'EGRESO', 'CANCELADA', 100]]);
  });

  it('releer el pago no da vuelta un rescate de inversión', async () => {
    const inversion = (sub_type) => pago({
      operation_type: 'investment', description: null, payer: { id: 1 }, collector_id: 1,
      point_of_interaction: { type: 'INVESTMENT', sub_type, business_info: { branch: 'Marketplace de inversiones' }, transaction_data: { operation_id: 'OP1' } },
    });
    const kind = async () => (await Transacciones.find({}).lean()).map((t) => [t.tipo, t.origen.metadata.movementKind]);
    await previa({ tipo: 'INGRESO' }, { movementKind: 'INVESTMENT_OUT', operationType: 'investment', businessBranch: 'Marketplace de inversiones' });
    for (let i = 0; i < 2; i++) {
      await inversion();
      expect(await kind()).toEqual([['INGRESO', 'INVESTMENT_OUT']]);
    }
    await Transacciones.deleteMany({});
    await inversion('SUBSCRIPTION');
    expect(await kind()).toEqual([['EGRESO', 'INVESTMENT_IN']]);
  });

  it('volver a sincronizar conserva los datos que no vienen en la lectura', async () => {
    await previa({}, { prestamoTotal: 390 });
    await pago({ description: 'Otra' });
    await sync(fila(ID, 'REFUND', 30), fila(ID, 'SETTLEMENT', -100));
    const t = await Transacciones.findOne({ 'origen.transaccionId': ID }).lean();
    expect(t.origen.metadata).toMatchObject({ prestamoTotal: 390, montoDevuelto: 30 });
  });

  it('devoluciones que llegan en reportes distintos se acumulan una sola vez', async () => {
    await sync(fila(ID, 'SETTLEMENT', -100));
    for (const liquidada of ['2026-06-01', '2026-06-02', '2026-06-02']) await sync(fila(ID, 'REFUND', 30, { liquidada }));
    expect(await guardadas()).toEqual([[ID, 'EGRESO', 'COMPLETADA', 40]]);
  });

  it('compra con Visa devuelta a la cuenta: entra como movimiento propio, una vez', async () => {
    await previa({}, { paymentMethodType: 'credit_card', paymentMethodId: 'visa' });
    for (let i = 0; i < 2; i++) {
      await sync(fila(ID, 'REFUND', 20, { medio: 'credit_card' }), fila(ID, 'REFUND', 17, { medio: 'credit_card' }));
      expect(await guardadas()).toEqual([[ID, 'EGRESO', 'COMPLETADA', 100], [`${ID}-devolucion`, 'INGRESO', 'COMPLETADA', 37]]);
    }
    expect(await saldo()).toBe(37);
  });

  it('si el pago aparece después, la devolución suelta no se duplica', async () => {
    await sync(fila(ID, 'REFUND', 30));
    expect(await saldo()).toBe(30);
    await sync(fila(ID, 'SETTLEMENT', -100));
    expect(await saldo()).toBe(-70);
    await sync(fila(ID, 'SETTLEMENT', -100), fila(ID, 'REFUND', 30));
    expect(await guardadas()).toEqual([[ID, 'EGRESO', 'COMPLETADA', 70]]);
  });

  it('transferencia recibida y devuelta: no suma', async () => {
    await sync(fila(ID, 'MONEY_TRANSFER', -20000), fila(ID, 'MONEY_TRANSFER', 20000));
    expect(await saldo()).toBe(0);
  });
});
