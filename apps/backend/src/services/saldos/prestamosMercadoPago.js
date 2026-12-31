const RE_PAGO = /pago de (cuotas de mercado cr[eé]dito|cr[eé]ditos de mercado pago)/i;
const centavos = (n) => Math.round(n * 100) / 100;

/** Trae solo lo que puede ser un préstamo; `tipoMovimientoPrestamo` decide. */
export const FILTRO_PRESTAMOS = {
  $or: [
    { tipo: 'INGRESO', 'origen.metadata.externalReference': /^loan-/i },
    { tipo: 'INGRESO', 'origen.metadata.counterpartyEmail': /^creditos@mercadopago\./i },
    { tipo: 'EGRESO', 'origen.metadata.description': RE_PAGO },
    { tipo: 'EGRESO', descripcion: RE_PAGO },
  ],
};

export function tipoMovimientoPrestamo(tx = {}) {
  const meta = tx.origen?.metadata || {};
  if (tx.tipo === 'INGRESO') {
    return /^loan-/i.test(meta.externalReference || '') ||
      /^creditos@mercadopago\./i.test(meta.counterpartyEmail || '')
      ? 'ALTA'
      : null;
  }
  return RE_PAGO.test(`${meta.description || ''} ${tx.descripcion || ''}`) ? 'PAGO' : null;
}

/** RAPIDO: se devuelve entero en días ("Short Loan"). PERSONAL: el resto, normalmente en cuotas. */
export function claseDePrestamo(tx = {}) {
  return /short loan/i.test(tx.origen?.metadata?.businessBranch || '') ? 'RAPIDO' : 'PERSONAL';
}

// Hasta 50 % por encima de lo que falta se toma como interés y no como pago de otro préstamo.
const TOPE_INTERES = 1.5;
const restante = (p) => (p.total ?? p.capital) - p.pagado;

/** A qué préstamo abierto va un pago: Mercado Pago no lo dice, se deduce por el importe. */
function elegirPrestamo(abiertos, monto) {
  return abiertos.find((p) => p.total && Math.abs(monto - restante(p)) <= restante(p) * 0.01) ||
    abiertos.find((p) => p.clase === 'RAPIDO' && !p.total && monto >= restante(p) && monto <= restante(p) * TOPE_INTERES) ||
    abiertos[0];
}

/**
 * Capital, interés y lo que falta devolver de cada préstamo. Mercado Pago no informa el interés:
 * sale del total a devolver que cargó el usuario (`prestamoTotal`) o, en los ya pagados, de lo que
 * se pagó por encima del capital. En uno abierto sin total, `interes` es null y `pendiente` es solo
 * capital. Un pago sin préstamo abierto no resta.
 */
export function calcularPrestamos(transacciones = []) {
  const prestamos = [];
  const orden = [...transacciones].sort((a, b) => new Date(a.fecha) - new Date(b.fecha));
  for (const tx of orden) {
    const tipo = tipoMovimientoPrestamo(tx);
    if (tipo === 'ALTA') {
      const total = Number(tx.origen?.metadata?.prestamoTotal);
      prestamos.push({
        id: String(tx._id),
        clase: claseDePrestamo(tx),
        fecha: tx.fecha,
        capital: tx.monto,
        total: total >= tx.monto ? total : null,
        pagado: 0,
      });
    } else if (tipo === 'PAGO') {
      let resto = tx.monto;
      while (resto > 0) {
        const p = elegirPrestamo(prestamos.filter((x) => restante(x) > 0.005), resto);
        if (!p) break;
        const falta = restante(p);
        const usa = !p.total && resto <= falta * TOPE_INTERES ? resto : Math.min(resto, falta);
        p.pagado = centavos(p.pagado + usa);
        resto = centavos(resto - usa);
      }
    }
  }
  const items = prestamos.map((p) => {
    const pendiente = Math.max(0, centavos(restante(p)));
    const total = p.total ?? (pendiente === 0 ? p.pagado : null);
    return { ...p, total, interes: total == null ? null : centavos(total - p.capital), pendiente };
  });
  return { pendiente: centavos(items.reduce((a, p) => a + p.pendiente, 0)), items };
}
