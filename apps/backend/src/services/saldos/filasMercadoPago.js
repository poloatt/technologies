import mongoose from 'mongoose';
import { buildEstadoFilter } from '../../utils/transaccionEstado.js';
import { MONTO_EFECTIVO } from './montoEfectivo.js';
import { FILTRO_RESERVAS, tramosDeReserva } from './reservasMercadoPago.js';
import {
  MP_EXTERNAL_FUNDING_METHODS,
  MP_EXTERNAL_PAYMENT_METHODS,
  MP_FLUJO_EXCLUDED_KINDS,
  MP_MOVEMENT_KINDS,
  expresionLadoRendimiento,
} from '../mercadoPagoUtils.js';

const KIND = '$origen.metadata.movementKind';

// aggregate no convierte los ids como find.
const oid = (id) => new mongoose.Types.ObjectId(String(id));

/** Períodos con plata reservada de la cuenta. `match`: condición extra para las filas. */
export async function leerTramosReserva(Model, { usuario, cuenta, asOf = null, match = {} } = {}) {
  const movs = await Model.aggregate([
    {
      $match: {
        ...(usuario ? { usuario: oid(usuario) } : {}),
        ...(cuenta ? { cuenta: oid(cuenta) } : {}),
        ...(asOf ? { fecha: asOf } : {}),
        ...match,
        estado: buildEstadoFilter('PAGADO'),
        ...FILTRO_RESERVAS,
      },
    },
    { $project: { _id: 0, fecha: 1, kind: KIND, monto: MONTO_EFECTIVO } },
  ]);
  return tramosDeReserva(movs);
}

/** Si la fila mueve el dinero en cuenta por ingresos y egresos comunes. */
function expresionFlujo() {
  // Egresos pagados con medios externos (tarjeta, débito bancario, Rapipago/PagoFácil,
  // validaciones) no salen del dinero en cuenta de Mercado Pago. Siguen siendo gastos en /stats.
  const pagadoCon = (medios) => ({
    $or: ['paymentMethodType', 'paymentMethodId', 'paymentMethod'].map((campo) => ({
      $in: [{ $toLower: { $ifNull: [`$origen.metadata.${campo}`, ''] } }, [...medios]],
    })),
  });
  const esEgresoExterno = {
    $and: [
      { $eq: ['$tipo', 'EGRESO'] },
      {
        $or: [
          { $eq: [{ $toLower: { $ifNull: ['$origen.metadata.operationType', ''] } }, 'card_validation'] },
          pagadoCon(MP_EXTERNAL_FUNDING_METHODS),
          { $and: [{ $eq: [KIND, 'PAYMENT'] }, pagadoCon(MP_EXTERNAL_PAYMENT_METHODS)] },
        ],
      },
    ],
  };
  return {
    $or: [
      // Un retiro cancelado devuelve la plata al dinero en cuenta aunque tenga statsExclude.
      { $eq: [{ $toUpper: { $ifNull: ['$origen.metadata.transactionType', ''] } }, 'WITHDRAWAL_CANCEL'] },
      // El saldo inicial es plata de la cuenta, pero no un ingreso del período (statsExclude).
      { $eq: [KIND, MP_MOVEMENT_KINDS.SALDO_INICIAL] },
      {
        $and: [
          { $ne: ['$origen.metadata.statsExclude', true] },
          { $ne: ['$origen.metadata.isInternal', true] },
          { $not: [{ $in: [KIND, [...MP_FLUJO_EXCLUDED_KINDS]] }] },
          { $not: [esEgresoExterno] },
        ],
      },
    ],
  };
}

/**
 * `$group` cuyas filas espera `calcularSaldosMercadoPago`. `extra` agrega claves al `_id`.
 * Lo usan los saldos en pantalla y el saldo inicial, para que hablen de la misma plata.
 */
export function grupoSaldosMercadoPago({ tramosReserva = [], inicioPeriodo = null, extra = {} } = {}) {
  const usdAmount = {
    $convert: { input: '$origen.metadata.usdAmount', to: 'double', onError: 0, onNull: 0 },
  };
  const ultimo = tramosReserva.at(-1);
  const reservaAbierta = ultimo && ultimo.hasta === null ? ultimo.desde : null;
  return {
    $group: {
      _id: {
        kind: KIND,
        tipo: '$tipo',
        moneda: '$moneda',
        compraventa: { $eq: ['$origen.metadata.compraventa', true] },
        flujo: expresionFlujo(),
        enPeriodo: inicioPeriodo ? { $gte: ['$fecha', inicioPeriodo] } : { $literal: true },
        side: expresionLadoRendimiento(tramosReserva),
        reservaVigente: reservaAbierta ? { $gte: ['$fecha', reservaAbierta] } : { $literal: false },
        ...extra,
      },
      total: { $sum: MONTO_EFECTIVO },
      usd: { $sum: usdAmount },
      face: {
        $sum: {
          $let: {
            vars: { u: usdAmount },
            in: { $cond: [{ $gt: ['$$u', 0] }, '$$u', MONTO_EFECTIVO] },
          },
        },
      },
    },
  };
}
