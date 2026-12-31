/**
 * Saldo inicial de Mercado Pago: la plata que ya había antes del primer movimiento informado.
 *
 * Mercado Pago no la informa (su API de saldo responde 403), así que se deduce:
 *  - Sin otro dato, es lo mínimo para que la cuenta nunca haya quedado en negativo. Es una
 *    estimación: si la cuenta nunca llegó a cero, había más.
 *  - Si la persona confirma cuánto tiene, es lo que falta para llegar a ese número.
 * Si para llegar a ese número la cuenta tuviera que haber quedado en negativo, no es saldo
 * inicial: falta registrar una salida. En ese caso no se ajusta nada y se avisa.
 */
import mongoose from 'mongoose';
import { Transacciones } from '../../models/Transacciones.js';
import { Cuentas } from '../../models/Cuentas.js';
import { BankConnection } from '../../models/BankConnection.js';
import { buildEstadoFilter } from '../../utils/transaccionEstado.js';
import { MP_MOVEMENT_KINDS, calcularSaldosMercadoPago } from '../mercadoPagoUtils.js';
import { grupoSaldosMercadoPago, leerTramosReserva } from './filasMercadoPago.js';

export const ID_SALDO_INICIAL = 'saldo-inicial';
export const ID_AJUSTE_RESERVA = 'ajuste-reserva';
const IDS_CALCULADOS = [ID_SALDO_INICIAL, ID_AJUSTE_RESERVA];
const CENTAVO = 0.01;
const AR_OFFSET_MS = 3 * 60 * 60 * 1000;

const redondear = (n) => Math.round((Number(n) || 0) * 100) / 100;
const diaAr = (fecha) => new Date(new Date(fecha).getTime() - AR_OFFSET_MS).toISOString().slice(0, 10);

/**
 * Recorre las filas (agrupadas con `_id.fecha`) y devuelve los saldos al final y el punto más bajo
 * del dinero en cuenta. El mínimo se mira al cierre de cada día: dentro del día Mercado Pago
 * informa algunos pagos segundos antes que la plata que los cubrió. Para el mínimo solo se aparta
 * lo guardado en reservas: de quién es cada interés es una suposición (ver reservasMercadoPago).
 */
export function recorrerSaldos(filas = [], { tramosReserva = [], monedaPesosId = null } = {}) {
  const dias = new Map();
  const instantes = new Map();
  for (const fila of filas) {
    const t = new Date(fila._id.fecha).getTime();
    if (!instantes.has(t)) instantes.set(t, []);
    instantes.get(t).push(fila);
  }
  const abiertoEn = (t) => tramosReserva.find((tramo) =>
    t >= tramo.desde.getTime() && (!tramo.hasta || t < tramo.hasta.getTime()));
  let cuenta = 0;
  let reserva = 0;
  let tramoActual = null;
  let reservaAntes = 0;
  let guardado = 0;
  let dinero = 0;
  let reservado = 0;
  for (const t of [...instantes.keys()].sort((a, b) => a - b)) {
    const tramo = abiertoEn(t) || null;
    if (tramo !== tramoActual) {
      tramoActual = tramo;
      reservaAntes = reserva;
      guardado = 0;
    }
    const delInstante = instantes.get(t);
    const s = calcularSaldosMercadoPago(delInstante, { monedaPesosId });
    guardado += calcularSaldosMercadoPago(
      delInstante.filter(({ _id }) => String(_id.kind).startsWith('RESERVE_')), { monedaPesosId },
    ).reservado;
    cuenta += s.dineroEnCuenta;
    reserva += s.reservado;
    // Lo que sobra de una reserva ya vacía es de la cuenta (ver saldosConReservaVigente).
    reservado = tramo ? reserva - reservaAntes : 0;
    dinero = cuenta + reserva - reservado;
    dias.set(diaAr(t), cuenta + reserva - (tramo ? guardado : 0));
  }
  const cierres = [...dias.values()];
  return {
    dinero: redondear(dinero),
    reservado: redondear(reservado),
    minimo: redondear(Math.min(0, ...cierres)),
    cierres: [...dias].map(([dia, valor]) => ({ dia, dinero: redondear(valor) })),
    primeraFecha: instantes.size ? new Date(Math.min(...instantes.keys())) : null,
  };
}

/**
 * Qué anotar para llegar al saldo real. `movimientos`: saldos sin saldo inicial (recorrerSaldos).
 * `real`: `{ dinero, reservado }`, o null para estimar.
 */
export function resolverSaldoInicial(movimientos, real = null) {
  const minimo = redondear(Math.max(0, -movimientos.minimo));
  if (!real) return { estado: 'ESTIMADO', inicial: minimo, ajusteReserva: 0, diferencia: 0 };
  const reservado = real.reservado ?? movimientos.reservado;
  const inicial = redondear(real.dinero + reservado - movimientos.dinero - movimientos.reservado);
  if (inicial < minimo - CENTAVO) {
    // Negativa: la app tiene de más, falta registrar una salida.
    return { estado: 'REVISAR', inicial: minimo, ajusteReserva: 0, diferencia: redondear(inicial - minimo) };
  }
  return {
    estado: 'CONFIRMADO',
    inicial,
    ajusteReserva: redondear(reservado - movimientos.reservado),
    diferencia: 0,
  };
}

/** Saldos de la cuenta recorridos desde el principio; sin `conCalculados`, solo lo que informó MP. */
export async function leerRecorrido({ usuario, cuenta, hasta = null, conCalculados = false }) {
  const sinCalculados = conCalculados ? {} : { 'origen.transaccionId': { $nin: IDS_CALCULADOS } };
  const asOf = hasta ? { $lte: hasta } : null;
  const tramosReserva = await leerTramosReserva(Transacciones, {
    usuario, cuenta: cuenta._id, asOf, match: sinCalculados,
  });
  const filas = await Transacciones.aggregate([
    {
      $match: {
        usuario: new mongoose.Types.ObjectId(String(usuario)),
        cuenta: cuenta._id,
        estado: buildEstadoFilter('PAGADO'),
        ...(asOf ? { fecha: asOf } : {}),
        ...sinCalculados,
      },
    },
    grupoSaldosMercadoPago({ tramosReserva, extra: { fecha: '$fecha' } }),
  ]).option({ allowDiskUse: true });
  return recorrerSaldos(filas, { tramosReserva, monedaPesosId: cuenta.moneda?._id ?? cuenta.moneda });
}

/** Crea, corrige o borra el movimiento calculado `id` para que valga `monto` (con signo). */
async function guardarCalculado({ conexion, cuenta, id, monto, fecha, kind, descripcion }) {
  const filtro = { cuenta: cuenta._id, 'origen.transaccionId': id };
  if (Math.abs(monto) < CENTAVO) {
    await Transacciones.deleteMany(filtro);
    return;
  }
  const valores = {
    descripcion: `MercadoPago - ${descripcion}`,
    monto: Math.abs(monto),
    montoNeto: Math.abs(monto),
    fecha,
    tipo: monto > 0 ? 'INGRESO' : 'EGRESO',
    categoria: 'Otro',
    estado: 'COMPLETADA',
    usuario: conexion.usuario,
    cuenta: cuenta._id,
    moneda: cuenta.moneda?._id ?? cuenta.moneda,
    origen: {
      tipo: 'MERCADOPAGO_MOVIMIENTO',
      conexionId: conexion._id,
      transaccionId: id,
      metadata: {
        movementKind: kind,
        source: 'saldo_inicial',
        description: descripcion,
        statsExclude: true,
        isInternal: kind !== MP_MOVEMENT_KINDS.SALDO_INICIAL,
        isTransfer: false,
      },
    },
  };
  const existente = await Transacciones.findOne(filtro);
  if (existente) {
    existente.set(valores);
    await existente.save();
  } else {
    await Transacciones.create(valores);
  }
}

/**
 * Recalcula el saldo inicial de una conexión y lo guarda. Con `real` toma ese saldo como cierto
 * en `real.en`; sin él usa el último confirmado y, si nunca se confirmó, estima.
 */
export async function recalcularSaldoInicial(conexion, { real = null } = {}) {
  const cuenta = await Cuentas.findById(conexion.cuenta).lean();
  if (!cuenta) return null;
  const previo = conexion.cargaInicial?.saldo;
  const confirmado = real
    ?? (previo?.real != null ? { dinero: previo.real, reservado: previo.realReservado ?? null, en: previo.en } : null);
  const movimientos = await leerRecorrido({
    usuario: conexion.usuario, cuenta, hasta: confirmado?.en ?? null,
  });
  const resultado = resolverSaldoInicial(movimientos, confirmado);
  if (movimientos.primeraFecha || resultado.inicial) {
    const primera = movimientos.primeraFecha ?? new Date(confirmado?.en ?? Date.now());
    await guardarCalculado({
      conexion,
      cuenta,
      id: ID_SALDO_INICIAL,
      monto: resultado.inicial,
      fecha: new Date(primera.getTime() - 1000),
      kind: MP_MOVEMENT_KINDS.SALDO_INICIAL,
      descripcion: 'Saldo inicial',
    });
  }
  const entraAReserva = resultado.ajusteReserva > 0;
  await guardarCalculado({
    conexion,
    cuenta,
    id: ID_AJUSTE_RESERVA,
    monto: -resultado.ajusteReserva,
    fecha: new Date(confirmado?.en ?? Date.now()),
    kind: entraAReserva ? MP_MOVEMENT_KINDS.RESERVE_LOCK : MP_MOVEMENT_KINDS.RESERVE_RELEASE,
    descripcion: 'Reserva anterior al historial',
  });
  const saldo = {
    estado: resultado.estado,
    inicial: resultado.inicial,
    diferencia: resultado.diferencia,
    ...(confirmado
      ? { real: confirmado.dinero, realReservado: confirmado.reservado, en: confirmado.en }
      : {}),
    actualizadoEn: new Date(),
  };
  await BankConnection.updateOne({ _id: conexion._id }, { $set: { 'cargaInicial.saldo': saldo } });
  return saldo;
}
