/**
 * Mercado Pago informa el pago y sus devoluciones (o reclamos) en filas aparte con el mismo
 * SOURCE_ID. Como se guarda una transacción por id, la última fila tapaba a la otra. Acá se
 * junta todo en la fila del pago, con sus devoluciones en una lista.
 */
const RE_DEVOLUCION = /^(REFUND|CHARGEBACK|DISPUTE)(_SHIPPING)?$/;
const centavos = (n) => Math.round(n * 100) / 100;
const idDe = (row) => String(row?.sourceId || row?.id || '');

export const idDevolucionAparte = (id) => `${id}-devolucion`;

const esDevolucion = (row) => RE_DEVOLUCION.test(String(row.transactionType || '').toUpperCase());

/** `clave` distingue dos devoluciones del mismo pago y no cambia al volver a leer el reporte. */
function listaDevoluciones(filas) {
  const vistas = new Map();
  return filas.map((row) => {
    const monto = centavos(row.netAmount || 0);
    const base = `${row.raw?.SETTLEMENT_DATE || row.date || ''}|${monto}`;
    const n = (vistas.get(base) || 0) + 1;
    vistas.set(base, n);
    return { clave: `${base}|${n}`, monto };
  });
}

export function unirDevoluciones(...listas) {
  const porClave = new Map();
  for (const d of listas.flat()) if (d?.clave) porClave.set(d.clave, { clave: d.clave, monto: d.monto });
  return [...porClave.values()];
}

/** Dentro de un reporte: deja una fila por pago con `devoluciones`; `soloDevolucion` si el pago no está. */
export function agruparDevoluciones(rows = []) {
  const grupos = new Map();
  for (const row of rows) {
    const id = idDe(row);
    if (id) grupos.set(id, [...(grupos.get(id) || []), row]);
  }
  const reemplazo = new Map(); // fila → fila con devoluciones, o null si se absorbió
  for (const filas of grupos.values()) {
    let devueltas = filas.filter(esDevolucion);
    let pago = filas.find((row) => !esDevolucion(row));
    if (!devueltas.length) {
      // Transferencia recibida y devuelta: dos filas iguales con signo opuesto.
      const entrada = filas.find((row) => row.transactionType === 'MONEY_TRANSFER' && row.netAmount > 0);
      const salidas = filas.filter((row) => row.transactionType === 'MONEY_TRANSFER' && row.netAmount < 0);
      if (!entrada || !salidas.length) continue;
      pago = entrada;
      devueltas = salidas;
    }
    for (const row of devueltas) reemplazo.set(row, null);
    const principal = pago || devueltas[0];
    reemplazo.set(principal, {
      ...principal,
      devoluciones: listaDevoluciones(devueltas),
      ...(pago ? {} : { soloDevolucion: true }),
    });
  }
  return rows.flatMap((row) => {
    if (!reemplazo.has(row)) return [row];
    return reemplazo.get(row) ? [reemplazo.get(row)] : [];
  });
}

/** Misma operación en dos reportes: gana la fila que trae el pago y se suman las devoluciones. */
export function unirFilasMismoId(a, b) {
  if (!a) return b;
  const devoluciones = unirDevoluciones(a.devoluciones || [], b.devoluciones || []);
  if (!devoluciones.length) return a;
  const conPago = a.soloDevolucion && !b.soloDevolucion ? b : a;
  return { ...conPago, devoluciones };
}

/**
 * Importes de un pago después de sus devoluciones. Devuelto por completo: se cancela y conserva el
 * importe original, como ya hace la app con los pagos `refunded`. Parcial: queda lo que costó.
 * `signo` es el del pago: 1 si entró plata, -1 si salió.
 */
export function aplicarDevoluciones({ bruto, neto, signo, devoluciones = [] }) {
  const suma = devoluciones.reduce((acc, d) => acc + (Number(d.monto) || 0), 0);
  const devuelto = centavos(Math.min(neto, Math.max(0, -signo * suma)));
  if (devuelto > 0 && neto - devuelto <= 0.005) return { monto: bruto, montoNeto: neto, devuelto, cancelada: true };
  return {
    monto: centavos(bruto - devuelto),
    montoNeto: centavos(neto - devuelto),
    devuelto,
    cancelada: false,
  };
}
