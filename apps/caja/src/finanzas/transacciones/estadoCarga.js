const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export const urlSaldoReal = (conexionId) => `/api/bankconnections/mercadopago/saldo-real/${conexionId}`;

/** "oct 2025": hasta dónde llegó el historial, en hora argentina. */
export function mesDeCarga(desde) {
  const fecha = desde ? new Date(desde) : null;
  if (!fecha || Number.isNaN(fecha.getTime())) return '';
  const [anio, mes] = fecha
    .toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' })
    .split('-');
  return `${MESES[Number(mes) - 1]} ${anio}`;
}

/**
 * Qué mostrar debajo del nombre de la cuenta: 'cargando', 'revisar', 'preguntar', 'control' o null.
 * La pregunta es sobre el saldo de hoy: en un período pasado, o con los montos ocultos, no va.
 */
export function vistaDeCarga(saldos, { hoy, showValues = true } = {}) {
  const { carga, control } = saldos || {};
  if (carga?.estado === 'CARGANDO') return 'cargando';
  if (!showValues || (saldos?.fechaFin && saldos.fechaFin < hoy)) return null;
  const saldo = saldos?.dineroEnCuentaFuente === 'ledger' ? carga?.saldo?.estado : null;
  if (saldo === 'REVISAR') return 'revisar';
  // Un repetido cambia el saldo: se resuelve antes de preguntar si coincide.
  if (control?.problemas?.length) return 'control';
  return saldo === 'ESTIMADO' ? 'preguntar' : null;
}

/** "3 mar", con el año si no es el actual. */
function diaCorto(fecha, hoy = new Date()) {
  const partes = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).split('-').map(Number);
  const [anio, mes, dia] = partes(fecha);
  return `${dia} ${MESES[mes - 1]}${anio === partes(hoy)[0] ? '' : ` ${anio}`}`;
}

export function textoProblema(problema, formatear, hoy = new Date()) {
  if (problema.tipo === 'REPETIDO') {
    return `¿Repetido? ${formatear(problema.monto)} · ${diaCorto(problema.fecha, hoy)}`;
  }
  const cuando = problema.saldo === 'Pesos' ? ` · ${diaCorto(problema.fecha, hoy)}` : '';
  return `${problema.saldo} en ${formatear(problema.monto)}${cuando}`;
}

/** "Al día · 30 dic 14:05" cuando el último control no encontró nada. */
export function textoAlDia(control) {
  if (!control?.revisadoEn || control.problemas?.length) return null;
  const hora = new Date(control.revisadoEn).toLocaleTimeString('es-AR', {
    hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Argentina/Buenos_Aires',
  });
  return `Al día · ${diaCorto(control.revisadoEn)} ${hora}`;
}

/** Qué va a pasar si se guarda ese saldo real, comparado con lo que muestra la app. */
export function efectoSaldoReal({ dinero, reservado }, saldos, formatear) {
  const app = (saldos?.dineroEnCuenta || 0) + (saldos?.reservado || 0);
  const diferencia = Math.round((dinero + reservado - app) * 100) / 100;
  if (Math.abs(diferencia) < 0.5) return 'Coincide con la app';
  return diferencia > 0
    ? `Se suman ${formatear(diferencia)} a tu saldo inicial`
    : `Son ${formatear(-diferencia)} menos que en la app`;
}
