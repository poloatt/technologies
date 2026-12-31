/**
 * Control de una cuenta de Mercado Pago después de cada sincronización. Busca lo que delata un
 * error de datos y lo guarda en `control` de la conexión; no corrige nada por su cuenta.
 *
 *  - NEGATIVO: Pesos cerró un día por debajo de cero, o Reservado o Invertido están en negativo.
 *    Falta un ingreso o sobra una salida.
 *  - REPETIDO: el mismo movimiento con dos ids, uno de la API de pagos y otro del reporte.
 *
 * La diferencia con el saldo confirmado por la persona vive en `cargaInicial.saldo`.
 */
import { BankConnection } from '../models/BankConnection.js';
import { Cuentas } from '../models/Cuentas.js';
import { Transacciones } from '../models/Transacciones.js';
import { buildEstadoFilter } from '../utils/transaccionEstado.js';
import { leerSaldos } from './mercadoPagoAnclaService.js';
import { ID_SALDO_INICIAL, leerRecorrido, recalcularSaldoInicial } from './saldos/saldoInicialMercadoPago.js';

const HORA = 60 * 60 * 1000;
const VENTANA_REPETIDO_MS = 2 * HORA;
/** Un ingreso puede llegar en el reporte del día siguiente: antes de eso no es un faltante. */
const MARGEN_REPORTE_MS = 48 * HORA;
/** Un peso: por debajo es redondeo. */
const TOLERANCIA = 1;
const MAX_PROBLEMAS = 20;
// Las salidas a banco solo existen en el reporte: no pueden repetir un pago.
const SOLO_EN_REPORTE = /^(PAYOUTS?|WITHDRAWAL(_CANCEL)?)$/i;

/**
 * Pares repetidos. Un pago normal se une por id con su fila del reporte, así que solo se comparan
 * los que quedaron de un solo lado. Dos compras iguales de verdad vienen por el mismo lado.
 */
export function buscarRepetidos(filas = []) {
  const deUnLado = (lado) => filas
    .filter((f) => {
      const m = f.origen?.metadata || {};
      if (lado === 'reporte') {
        return f.origen.tipo === 'MERCADOPAGO_MOVIMIENTO' && m.source === 'settlement_report'
          && !m.paymentId && !SOLO_EN_REPORTE.test(m.transactionType || '');
      }
      return f.origen?.tipo === 'MERCADOPAGO_PAGO' && !/^settlement/.test(m.source || '')
        && m.isInternal !== true;
    })
    .sort((a, b) => a.fecha - b.fecha);
  const pagos = deUnLado('pagos');
  const usados = new Set();
  const repetidos = [];
  for (const fila of deUnLado('reporte')) {
    let mejor = -1;
    let distancia = VENTANA_REPETIDO_MS + 1;
    pagos.forEach((pago, i) => {
      const d = Math.abs(pago.fecha - fila.fecha);
      if (d < distancia && !usados.has(i) && pago.tipo === fila.tipo
        && String(pago.moneda) === String(fila.moneda) && Math.abs(pago.monto - fila.monto) < 0.01) {
        mejor = i;
        distancia = d;
      }
    });
    if (mejor < 0) continue;
    usados.add(mejor);
    repetidos.push({
      tipo: 'REPETIDO',
      clave: `REPETIDO:${fila.origen.transaccionId}`,
      transaccionId: fila.origen.transaccionId,
      monto: fila.monto,
      fecha: fila.fecha,
    });
  }
  return repetidos;
}

/** `cierres`: Pesos al final de cada día. `null` si no se conoce el historial anterior. */
export function buscarNegativos({ cierres = null, reservado = 0, invertido = 0 } = {}, ahora = new Date()) {
  const problemas = [];
  const limite = new Date(ahora.getTime() - MARGEN_REPORTE_MS).toISOString().slice(0, 10);
  const bajos = (cierres || []).filter((c) => c.dinero < -TOLERANCIA && c.dia <= limite);
  if (bajos.length) {
    const { dia, dinero } = bajos.reduce((a, b) => (b.dinero < a.dinero ? b : a));
    problemas.push({
      tipo: 'NEGATIVO', clave: `NEGATIVO:Pesos:${dia}`, saldo: 'Pesos', monto: dinero, fecha: new Date(`${dia}T12:00:00-03:00`),
    });
  }
  for (const [saldo, monto] of [['Reservado', reservado], ['Invertido', invertido]]) {
    if (monto < -TOLERANCIA) {
      problemas.push({ tipo: 'NEGATIVO', clave: `NEGATIVO:${saldo}`, saldo, monto: Math.round(monto * 100) / 100, fecha: ahora });
    }
  }
  return problemas;
}

/** Revisa la cuenta de una conexión y guarda el resultado. Durante la primera carga no corre. */
export async function controlarCuenta(conexionId, { ahora = new Date() } = {}) {
  const conexion = await BankConnection.findById(conexionId).lean();
  if (!conexion || conexion.cargaInicial?.estado === 'CARGANDO') return null;
  const cuenta = await Cuentas.findById(conexion.cuenta).lean();
  if (!cuenta) return null;
  const { usuario } = conexion;

  // Sin toda la historia ni saldo inicial, un negativo viejo no dice nada.
  const conHistoria = conexion.cargaInicial?.estado === 'LISTA'
    || await Transacciones.exists({ cuenta: cuenta._id, 'origen.transaccionId': ID_SALDO_INICIAL });
  const [recorrido, saldos, filas] = await Promise.all([
    conHistoria ? leerRecorrido({ usuario, cuenta, conCalculados: true }) : null,
    leerSaldos({ usuarioId: usuario, cuentaId: cuenta._id }),
    Transacciones.find({
      cuenta: cuenta._id,
      estado: buildEstadoFilter('PAGADO'),
      'origen.metadata.source': { $nin: ['settlement_enriched', 'saldo_inicial'] },
      'origen.tipo': { $in: ['MERCADOPAGO_PAGO', 'MERCADOPAGO_MOVIMIENTO'] },
    }).select('fecha monto tipo moneda origen').lean(),
  ]);
  const descartados = new Set(conexion.control?.descartados || []);
  const problemas = [
    ...buscarNegativos({ cierres: recorrido?.cierres, reservado: saldos?.reservado, invertido: saldos?.invertido }, ahora),
    ...buscarRepetidos(filas).sort((a, b) => b.fecha - a.fecha),
  ].filter((p) => !descartados.has(p.clave)).slice(0, MAX_PROBLEMAS);
  const control = { revisadoEn: ahora, problemas };
  await BankConnection.updateOne(
    { _id: conexion._id },
    { $set: { 'control.revisadoEn': ahora, 'control.problemas': problemas } },
  );
  return control;
}

/**
 * Respuesta de la persona a un aviso. `quitar` borra la copia que vino del reporte y anota su id
 * para que la próxima sincronización no la vuelva a crear; el pago original no se toca.
 */
export async function resolverProblema(conexion, { clave, accion }) {
  const problema = (conexion.control?.problemas || []).find((p) => p.clave === clave);
  if (!problema) return null;
  if (accion === 'quitar') {
    if (problema.tipo !== 'REPETIDO') return null;
    // Primero se anota: si algo falla a mitad de camino, no reaparece.
    await BankConnection.updateOne({ _id: conexion._id }, { $addToSet: { 'control.quitados': problema.transaccionId } });
    await Transacciones.deleteOne({
      cuenta: conexion.cuenta,
      usuario: conexion.usuario,
      'origen.transaccionId': problema.transaccionId,
      'origen.metadata.source': 'settlement_report',
    });
    // La copia también había entrado en la cuenta del saldo inicial.
    if (conexion.cargaInicial?.estado === 'LISTA') await recalcularSaldoInicial(conexion);
  } else {
    await BankConnection.updateOne({ _id: conexion._id }, { $addToSet: { 'control.descartados': clave } });
  }
  return controlarCuenta(conexion._id);
}

/** Lo que necesita la pantalla. null si todavía no se controló. */
export function resumenControl(conexion) {
  const control = conexion?.control;
  if (!control?.revisadoEn) return null;
  return {
    conexionId: String(conexion._id),
    revisadoEn: control.revisadoEn,
    problemas: (control.problemas || []).map(({ tipo, clave, saldo, monto, fecha }) => ({ tipo, clave, saldo, monto, fecha })),
  };
}
