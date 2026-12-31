/**
 * Primera carga de una cuenta de Mercado Pago: lo reciente y después todo el historial, hacia
 * atrás, en el servidor. Se retoma sola si Mercado Pago demora un reporte, se agota el cupo o se
 * reinicia el servidor. Al terminar calcula el saldo inicial.
 *
 * El estado vive en `cargaInicial` de la conexión, aparte de `mercadopago`, que cada
 * sincronización reescribe entero. Las conexiones sin `cargaInicial` no pasan por acá.
 */
import crypto from 'crypto';
import { BankConnection } from '../models/BankConnection.js';
import { controlarCuenta } from './mercadoPagoControl.js';
import { recalcularSaldoInicial } from './saldos/saldoInicialMercadoPago.js';

const MIN = 60 * 1000;
const HORA = 60 * MIN;
/** Piso del historial. La sincronización lo acota a la fecha de alta de la cuenta. */
const HISTORIAL_DESDE = '2010-01-01';
/** Una corrida cortada sin avisar libera la carga pasado este tiempo. Se renueva en cada tramo. */
const TURNO_MS = 15 * MIN;
const ESPERA_BASE_MS = 3 * MIN;
const ESPERA_MAX_MS = 6 * HORA;
const RECIENTE_VENCE_MS = 20 * HORA;
const RECIENTE_FINAL_MS = HORA;
const PASOS_MAX = 240;
/** Intentos seguidos sin avanzar para avisar que está demorada (alrededor de una hora y media). */
export const FALLOS_DEMORADA = 5;

export const nuevaCargaInicial = (now = new Date()) => ({
  estado: 'CARGANDO',
  iniciadaEn: now,
  proximoIntento: now,
  fallos: 0,
});

export const estaCargando = (conexion) => conexion?.cargaInicial?.estado === 'CARGANDO';

/** Espera antes de reintentar. Con el cupo diario agotado no sirve insistir enseguida. */
export function esperaReintento(fallos, { cupoAgotado = false } = {}) {
  if (cupoAgotado) return ESPERA_MAX_MS;
  return Math.min(ESPERA_BASE_MS * 2 ** Math.max(0, fallos - 1), ESPERA_MAX_MS);
}

/** Lo que necesita la pantalla. null si la conexión no usa carga automática. */
export function resumenCarga(conexion) {
  const carga = conexion?.cargaInicial;
  if (!carga?.estado) return null;
  const saldo = carga.saldo;
  return {
    conexionId: String(conexion._id),
    estado: carga.estado,
    desde: conexion.mercadopago?.historial?.cubiertoHasta || null,
    demorada: carga.estado === 'CARGANDO' && (Number(carga.fallos) || 0) >= FALLOS_DEMORADA,
    actualizadoEn: conexion.configuracion?.ultimaSincronizacion || null,
    saldo: saldo?.estado
      ? { estado: saldo.estado, inicial: saldo.inicial ?? 0, diferencia: saldo.diferencia ?? 0 }
      : null,
  };
}

/** Qué impidió completar un tramo: null si se completó. */
function motivoEspera(resultado) {
  if (!resultado || resultado.exito === false) return { cupoAgotado: false };
  const errores = resultado.detalles?.errores || [];
  const historial = resultado.historial;
  const cupoAgotado = Boolean(historial?.cuotaAgotada) || errores.some((e) => e.quotaExceeded);
  const incompleto = historial
    ? historial.pendiente
    : resultado.settlementPending || errores.some((e) =>
      e.tipo === 'pagos' || (e.tipo === 'settlement_report' && !e.missingWithdrawals));
  return cupoAgotado || incompleto ? { cupoAgotado } : null;
}

const cursor = (historial) => (historial?.cubiertoHasta ? new Date(historial.cubiertoHasta).getTime() : Infinity);

/**
 * Avanza la carga de una conexión hasta terminar o hasta que haya que esperar.
 * Dos corridas a la vez no se pisan: solo sigue la que tomó el turno.
 */
export async function avanzarCarga(conexionId, { service, ahora = () => new Date() } = {}) {
  const ejecutor = crypto.randomUUID();
  const propia = { _id: conexionId, 'cargaInicial.ejecutor': ejecutor };
  const turno = () => ({ 'cargaInicial.ejecutandoHasta': new Date(ahora().getTime() + TURNO_MS) });

  const tomada = await BankConnection.findOneAndUpdate(
    {
      _id: conexionId,
      estado: 'ACTIVA',
      'cargaInicial.estado': 'CARGANDO',
      $or: [
        { 'cargaInicial.ejecutandoHasta': null },
        { 'cargaInicial.ejecutandoHasta': { $lte: ahora() } },
      ],
    },
    { $set: { 'cargaInicial.ejecutor': ejecutor, ...turno() } },
    { new: true },
  );
  if (!tomada) return { estado: 'OCUPADA' };

  const soltar = (set = {}) => BankConnection.updateOne(propia, {
    $set: set,
    $unset: { 'cargaInicial.ejecutor': '', 'cargaInicial.ejecutandoHasta': '' },
  });
  let fallos = Number(tomada.cargaInicial.fallos) || 0;
  const esperar = async (motivo) => {
    fallos += 1;
    await soltar({
      'cargaInicial.fallos': fallos,
      'cargaInicial.proximoIntento': new Date(ahora().getTime() + esperaReintento(fallos, motivo)),
    });
    return { estado: 'ESPERANDO' };
  };

  try {
    let completo = false;
    for (let paso = 0; paso < PASOS_MAX; paso += 1) {
      // Cada tramo arranca con la conexión recién leída: la sincronización la reescribe.
      const conexion = await BankConnection.findOneAndUpdate(propia, { $set: turno() }, { new: true });
      if (!conexion || !estaCargando(conexion)) return { estado: 'OCUPADA' };

      const reciente = conexion.cargaInicial.recienteEn?.getTime() ?? 0;
      const vence = completo ? RECIENTE_FINAL_MS : RECIENTE_VENCE_MS;
      if (ahora().getTime() - reciente > vence) {
        const resultado = await service.sincronizarConexion(conexion, { mode: 'rapido' });
        const motivo = motivoEspera(resultado);
        if (motivo) return await esperar(motivo);
        fallos = 0;
        await BankConnection.updateOne(propia, {
          $set: { 'cargaInicial.recienteEn': ahora(), 'cargaInicial.fallos': 0 },
        });
        continue;
      }
      if (completo) {
        await recalcularSaldoInicial(conexion);
        await soltar({ 'cargaInicial.estado': 'LISTA', 'cargaInicial.completadaEn': ahora() });
        await controlarCuenta(conexionId, { ahora: ahora() }).catch((error) =>
          console.error('No se pudo controlar la cuenta:', error.message));
        return { estado: 'LISTA' };
      }

      const antes = cursor(conexion.mercadopago?.historial);
      const resultado = await service.sincronizarConexion(conexion, {
        mode: 'historial',
        since: HISTORIAL_DESDE,
      });
      const motivo = motivoEspera(resultado);
      if (motivo) return await esperar(motivo);
      const { historial } = resultado;
      const esRevision = Boolean(historial?.revision?.beginDate);
      completo = Boolean(resultado.historialCompleto || (historial?.completo && !esRevision));
      if (!completo && !esRevision && !(cursor(historial) < antes)) return await esperar({});
      fallos = 0;
      await BankConnection.updateOne(propia, { $set: { 'cargaInicial.fallos': 0 } });
    }
    await soltar({ 'cargaInicial.proximoIntento': ahora() });
    return { estado: 'ESPERANDO' };
  } catch (error) {
    console.error('Carga inicial de Mercado Pago interrumpida:', {
      conexionId: String(conexionId),
      error: error.message,
    });
    return await esperar({});
  }
}

/** Ids de las cargas a las que ya les toca seguir. */
export async function cargasPorRetomar({ ahora = new Date(), limite = 3 } = {}) {
  const docs = await BankConnection.find({
    tipo: 'MERCADOPAGO',
    estado: 'ACTIVA',
    'cargaInicial.estado': 'CARGANDO',
    'cargaInicial.proximoIntento': { $lte: ahora },
    $or: [
      { 'cargaInicial.ejecutandoHasta': null },
      { 'cargaInicial.ejecutandoHasta': { $lte: ahora } },
    ],
  }).sort({ 'cargaInicial.proximoIntento': 1 }).limit(limite).select('_id').lean();
  return docs.map((d) => d._id);
}
