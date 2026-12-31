import { calcularPrestamos, tipoMovimientoPrestamo } from '../saldos/prestamosMercadoPago.js';

const alta = (fecha, monto, extra = {}) => ({ _id: fecha, fecha, monto, tipo: 'INGRESO', origen: { metadata: { externalReference: 'loan-1', ...extra } } });
const rapido = (fecha, monto, extra = {}) => alta(fecha, monto, { businessBranch: 'Short Loan - Outlay', ...extra });
const resumen = (r) => r.items.map((p) => [p.clase, p.pagado, p.interes, p.pendiente]);
const pago = (fecha, monto) => ({ _id: fecha, fecha, monto, tipo: 'EGRESO', origen: { metadata: { description: 'Pago de Créditos de Mercado Pago' } } });

describe('préstamos de Mercado Pago', () => {
  it('reconoce el alta y el pago, no la carga con débito para pagar una deuda ni otros pagos', () => {
    expect(tipoMovimientoPrestamo(alta('2026-01-31', 1))).toBe('ALTA');
    expect(tipoMovimientoPrestamo(pago('2026-02-23', 1))).toBe('PAGO');
    expect(tipoMovimientoPrestamo({ tipo: 'EGRESO', descripcion: 'MercadoPago - Pago de cuotas de Mercado Crédito' })).toBe('PAGO');
    expect(tipoMovimientoPrestamo({ tipo: 'INGRESO', origen: { metadata: { counterpartyName: 'Créditos de Mercado Pago', externalReference: 'DA PAGO DEUDA' } } })).toBeNull();
    expect(tipoMovimientoPrestamo({ tipo: 'EGRESO', descripcion: 'Edesur' })).toBeNull();
  });

  it('caso real: separa los tipos y saca el interés del que ya se pagó', () => {
    const r = calcularPrestamos([
      alta('2026-12-22', 300000), rapido('2026-12-30', 100000),
      pago('2026-02-23', 203644.64), rapido('2026-01-31', 183750), pago('2025-12-07', 2343.71),
    ]);
    expect(r.pendiente).toBe(400000);
    expect(resumen(r)).toEqual([['RAPIDO', 203644.64, 19894.64, 0], ['PERSONAL', 0, null, 300000], ['RAPIDO', 0, null, 100000]]);
  });

  it('devolver el dinero rápido no baja el préstamo más viejo', () => {
    const r = calcularPrestamos([alta('2026-12-22', 300000), rapido('2026-12-30', 100000), pago('2027-01-20', 112000)]);
    expect(resumen(r)).toEqual([['PERSONAL', 0, null, 300000], ['RAPIDO', 112000, 12000, 0]]);
  });

  it('con el total cargado, lo pendiente incluye el interés y no cierra antes', () => {
    const r = calcularPrestamos([alta('2026-01-01', 300, { prestamoTotal: 390 }), pago('2026-02-01', 330)]);
    expect(resumen(r)).toEqual([['PERSONAL', 330, 90, 60]]);
  });

  it('ignora un total menor al capital', () => {
    expect(resumen(calcularPrestamos([alta('2026-01-01', 300, { prestamoTotal: 10 })]))).toEqual([['PERSONAL', 0, null, 300]]);
  });

  it('un pago mucho mayor sigue con el préstamo siguiente', () => {
    const r = calcularPrestamos([alta('2026-01-01', 100), alta('2026-01-02', 200), pago('2026-02-01', 150.5)]);
    expect(r.pendiente).toBe(149.5);
  });

  it('sin préstamos no hay deuda', () => expect(calcularPrestamos([])).toEqual({ pendiente: 0, items: [] }));
});
