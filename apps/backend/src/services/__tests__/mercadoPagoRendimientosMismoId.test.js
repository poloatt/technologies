import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Cuentas, Monedas, Transacciones, COLORES_MONEDA } from '../../models/index.js';
import { BankSyncService } from '../bankSyncService.js';
import { parseSettlementCsv } from '../mercadoPagoCsvParser.js';

const HEAD = 'SOURCE_ID;TRANSACTION_TYPE;PAYMENT_METHOD;PAYMENT_METHOD_TYPE;DESCRIPTION;EXTERNAL_REFERENCE;TRANSACTION_AMOUNT;SETTLEMENT_NET_AMOUNT;TRANSACTION_CURRENCY;TRANSACTION_DATE';
const FECHA = '2026-12-01T01:01:36.000-03:00';
const interes = (id, n, moneda = 'ARS') => `${id};SETTLEMENT;;;;;${n};${n};${moneda};${FECHA}`;
const csv = (...filas) => [HEAD, ...filas].join('\n');
// Caso real del 1 de diciembre de 2026: un interés por pot, todos con el mismo SOURCE_ID.
const DIA = [15.91, 128.8, 6.71, 173.22].map((n) => interes('1753935513457', n));

describe('intereses del mismo día en el reporte', () => {
  it('suma las filas que comparten SOURCE_ID', () => {
    const rows = parseSettlementCsv(csv(...DIA, interes('1753935513999', 9)));
    expect(rows.map((r) => [r.sourceId, r.amount, r.netAmount])).toEqual([
      ['1753935513457', 324.64, 324.64], ['1753935513999', 9, 9],
    ]);
    expect(rows[0].raw.SETTLEMENT_NET_AMOUNT).toBe('324.64');
  });

  it('no mezcla monedas ni suma pagos, devoluciones o débitos con el mismo id', () => {
    const rows = parseSettlementCsv(csv(
      interes('1', 5), interes('1', 2, 'USD'),
      `2;SETTLEMENT;account_money;account_money;Uber;;-100;-100;ARS;${FECHA}`,
      `2;REFUND;account_money;account_money;Uber;;40;40;ARS;${FECHA}`,
      `3;SETTLEMENT;;;;;-50;-50;ARS;${FECHA}`,
      `3;SETTLEMENT;;;;;-50;-50;ARS;${FECHA}`,
    ));
    expect(rows.map((r) => r.netAmount)).toEqual([5, 2, -100, -50, -50]);
  });
});

describe('sincronizar los intereses', () => {
  let mongo; let cuenta; let conexion; const service = new BankSyncService();
  const sync = (texto) => service.procesarMovimientosReporte(
    service.mergeMovimientosMp(parseSettlementCsv(texto)), conexion, cuenta, '1',
  );
  const guardados = async () => (await Transacciones.find({ cuenta: cuenta._id }).lean())
    .map((t) => [t.origen.metadata.movementKind, t.monto, t.montoNeto]);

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

  it('guarda el total del día y repetir la sincronización, en otro orden, no lo cambia', async () => {
    await sync(csv(...DIA));
    expect(await guardados()).toEqual([['INVESTMENT_YIELD', 324.64, 324.64]]);
    await sync(csv(...[...DIA].reverse()));
    expect(await guardados()).toEqual([['INVESTMENT_YIELD', 324.64, 324.64]]);
  });

  it('corrige una fila que había quedado con un importe parcial', async () => {
    await sync(csv(DIA[1]));
    await Transacciones.updateMany({}, { $set: { montoNeto: 15.91 } });
    await sync(csv(...DIA));
    expect(await guardados()).toEqual([['INVESTMENT_YIELD', 324.64, 324.64]]);
  });
});
