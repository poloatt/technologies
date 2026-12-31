import { agruparDevoluciones } from './saldos/devolucionesMercadoPago.js';

/**
 * Parser para reportes Account Money (CSV) de Mercado Pago.
 * Usado tanto para descargas vía API como importación manual.
 */

function detectSeparator(headerLine) {
  const semicolons = (headerLine.match(/;/g) || []).length;
  const commas = (headerLine.match(/,/g) || []).length;
  return semicolons >= commas ? ';' : ',';
}

function parseCsvLine(line, separator) {
  const values = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === separator && !inQuotes) {
      values.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  values.push(current.trim());
  return values;
}

export function parseSettlementCsv(csvText) {
  if (!csvText || typeof csvText !== 'string') {
    return [];
  }

  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return [];
  }

  const separator = detectSeparator(lines[0]);
  const headers = parseCsvLine(lines[0], separator).map((h) => h.toUpperCase());

  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const values = parseCsvLine(lines[i], separator);
    if (values.length === 0) continue;

    const row = {};
    headers.forEach((header, idx) => {
      row[header] = values[idx] ?? '';
    });
    rows.push(normalizeSettlementRow(row));
  }

  return agruparDevoluciones(sumarImpuestosDelMismoId(sumarRendimientosDelMismoId(rows)));
}

/**
 * La percepción sobre una compra en el exterior puede venir en otra fila (TAX_…) con el id del
 * pago. Se suma al pago: se guarda una transacción por id y una de las dos se perdía.
 */
function sumarImpuestosDelMismoId(rows) {
  const esImpuesto = (row) => /^TAX/i.test(row.transactionType);
  const extra = new Map();
  for (const row of rows) {
    if (!esImpuesto(row) || !row.sourceId) continue;
    if (!rows.some((r) => r.sourceId === row.sourceId && r.transactionType === 'SETTLEMENT' && r.netAmount < 0)) continue;
    extra.set(row.sourceId, (extra.get(row.sourceId) || 0) + row.netAmount);
  }
  if (!extra.size) return rows;
  return rows
    .filter((row) => !(esImpuesto(row) && extra.has(row.sourceId)))
    .map((row) => {
      if (row.transactionType !== 'SETTLEMENT' || !extra.has(row.sourceId)) return row;
      return { ...row, netAmount: Math.round((row.netAmount + extra.get(row.sourceId)) * 100) / 100 };
    });
}

/** El reporte no dice "rendimiento": es un SETTLEMENT a favor, sin medio, descripción ni referencia. */
function esFilaRendimiento(row) {
  return Boolean(row.sourceId) &&
    row.transactionType === 'SETTLEMENT' &&
    row.netAmount > 0 &&
    !row.paymentMethod && !row.paymentMethodType && !row.description && !row.externalReference;
}

/**
 * Mercado Pago acredita el interés de cada pot (y el de la cuenta) en filas separadas que
 * comparten SOURCE_ID y fecha. Aguas abajo se guarda una transacción por id, así que sin sumarlas
 * solo quedaba una. Va antes de unir reportes: entre reportes solapados las filas sí se repiten.
 */
export function sumarRendimientosDelMismoId(rows = []) {
  const porId = new Map();
  const salida = [];
  const centavos = (n) => Math.round(n * 100) / 100;
  for (const row of rows) {
    const key = esFilaRendimiento(row) ? `${row.sourceId}|${row.currency}` : null;
    const previa = key ? porId.get(key) : null;
    if (!previa) {
      const copia = key ? { ...row } : row;
      if (key) porId.set(key, copia);
      salida.push(copia);
      continue;
    }
    previa.amount = centavos((previa.amount || 0) + (row.amount || 0));
    previa.netAmount = centavos((previa.netAmount || 0) + (row.netAmount || 0));
    previa.feeAmount = centavos((previa.feeAmount || 0) + (row.feeAmount || 0));
    previa.raw = {
      ...previa.raw,
      TRANSACTION_AMOUNT: String(previa.amount),
      SETTLEMENT_NET_AMOUNT: String(previa.netAmount),
    };
  }
  return salida;
}

function primerNumero(...valores) {
  for (const valor of valores) {
    const n = parseFloat(valor);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function normalizeSettlementRow(row) {
  const sourceId = row.SOURCE_ID || row.source_id || '';
  // REAL_AMOUNT es lo que movió la cuenta, con impuestos y cargos. TRANSACTION_AMOUNT es el precio:
  // en un servicio del exterior faltan los impuestos, que no vienen en ninguna otra fila.
  const netAmount = primerNumero(
    row.SETTLEMENT_NET_AMOUNT, row.settlement_net_amount, row.REAL_AMOUNT, row.real_amount, row.TRANSACTION_AMOUNT
  ) ?? 0;
  const grossAmount = parseFloat(row.TRANSACTION_AMOUNT ?? row.transaction_amount ?? Math.abs(netAmount));
  const feeAmount = Math.abs(parseFloat(row.FEE_AMOUNT ?? row.fee_amount ?? row.MKP_FEE_AMOUNT ?? 0));

  return {
    id: sourceId || `${row.TRANSACTION_DATE}-${netAmount}-${row.TRANSACTION_TYPE}`,
    sourceId,
    transactionType: row.TRANSACTION_TYPE || row.transaction_type || '',
    description: row.DESCRIPTION || row.description || '',
    paymentMethod: row.PAYMENT_METHOD || row.payment_method || '',
    paymentMethodType: row.PAYMENT_METHOD_TYPE || row.payment_method_type || '',
    amount: grossAmount,
    netAmount,
    feeAmount,
    currency: row.TRANSACTION_CURRENCY || row.SETTLEMENT_CURRENCY || row.transaction_currency || 'ARS',
    date: row.TRANSACTION_DATE || row.SETTLEMENT_DATE || row.transaction_date,
    externalReference: row.EXTERNAL_REFERENCE || row.external_reference || '',
    raw: row
  };
}

export function extractBalanceFromRows(rows) {
  if (!rows.length) {
    return { available: null, unavailable: null };
  }

  const sorted = [...rows].sort((a, b) => new Date(b.date) - new Date(a.date));
  const lastNet = sorted.reduce((sum, r) => sum + (r.netAmount || 0), 0);

  return {
    available: lastNet,
    unavailable: 0
  };
}
