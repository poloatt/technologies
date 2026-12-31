/**
 * Plata que realmente movió la fila en la cuenta (expresión de agregación de MongoDB).
 *  - Egreso: el monto completo. `montoNeto` ahí descuenta la comisión que Mercado Pago le
 *    cobra al comercio, que nunca vuelve a quien paga.
 *  - Ingreso, rendimiento, devolución o contracargo: el neto acreditado; sin neto, monto − comisiones.
 * Saldos y flujo usan la misma expresión para que los números coincidan entre pantallas.
 */
const KINDS_CON_NETO = ['INVESTMENT_YIELD', 'YIELD', 'REFUND', 'CHARGEBACK'];

const bruto = { $abs: { $ifNull: ['$monto', 0] } };

export const MONTO_EFECTIVO = Object.freeze({
  $cond: [
    {
      $and: [
        { $eq: ['$tipo', 'EGRESO'] },
        { $not: [{ $in: ['$origen.metadata.movementKind', KINDS_CON_NETO] }] },
      ],
    },
    bruto,
    {
      $cond: [
        { $in: [{ $type: '$montoNeto' }, ['double', 'int', 'long', 'decimal']] },
        { $abs: '$montoNeto' },
        { $max: [0, { $subtract: [bruto, { $abs: { $ifNull: ['$comisiones.total', 0] } }] }] },
      ],
    },
  ],
});
