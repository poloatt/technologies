/**
 * Mercado Pago no dice de quién es cada interés. Mientras hay plata reservada se cuenta como de la
 * reserva; cuando se retiró todo lo guardado, la reserva quedó vacía y lo que rinde después, igual
 * que lo que no se retiró, es de la cuenta.
 */
const KINDS_RESERVA = ['RESERVE_LOCK', 'RESERVE_RELEASE', 'RESERVE_PAYMENT'];
const CENTAVO = 0.005;

export const FILTRO_RESERVAS = { 'origen.metadata.movementKind': { $in: KINDS_RESERVA } };

/**
 * Períodos con plata reservada: `{ desde, hasta, capital }`; `hasta` null si sigue abierta.
 * `movs`: `{ kind, fecha, monto }` de reservas. Se vacía cuando lo retirado alcanza lo guardado.
 */
export function tramosDeReserva(movs = []) {
  const orden = [...movs].sort((a, b) =>
    new Date(a.fecha) - new Date(b.fecha) ||
    (b.kind === 'RESERVE_LOCK') - (a.kind === 'RESERVE_LOCK'));
  const tramos = [];
  for (const { kind, fecha, monto } of orden) {
    let tramo = tramos.at(-1);
    const entra = kind === 'RESERVE_LOCK';
    if (!tramo || (entra && tramo.hasta)) {
      tramo = { desde: new Date(fecha), hasta: null, capital: 0 };
      tramos.push(tramo);
    }
    tramo.capital += (entra ? 1 : -1) * (Number(monto) || 0);
    if (!entra && tramo.capital <= CENTAVO) tramo.hasta = new Date(fecha);
  }
  return tramos;
}

/** Pasa a la cuenta lo que quedó anotado en reservas ya vacías. No cambia la suma de ambos. */
export function saldosConReservaVigente(saldos, tramos = [], rendimientoVigente = 0) {
  if (!tramos.length) return saldos;
  const ultimo = tramos.at(-1);
  const reservado = ultimo.hasta ? 0 : ultimo.capital + rendimientoVigente;
  return {
    ...saldos,
    reservado,
    dineroEnCuenta: saldos.dineroEnCuenta + saldos.reservado - reservado,
  };
}
