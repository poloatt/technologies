import { efectoSaldoReal, mesDeCarga, textoAlDia, textoProblema, vistaDeCarga } from '../../../../caja/src/finanzas/transacciones/estadoCarga.js';

const hoy = '2026-12-30';
const saldos = (carga, extra = {}) => ({ dineroEnCuentaFuente: 'ledger', fechaFin: '2026-12-31', carga, ...extra });
const lista = (estado) => ({ estado: 'LISTA', saldo: { estado } });

it('muestra el avance, la pregunta o el aviso según el estado', () => {
  expect(vistaDeCarga(saldos({ estado: 'CARGANDO' }), { hoy, showValues: false })).toBe('cargando');
  expect(vistaDeCarga(saldos(lista('ESTIMADO')), { hoy })).toBe('preguntar');
  expect(vistaDeCarga(saldos(lista('REVISAR')), { hoy })).toBe('revisar');
  expect(vistaDeCarga(saldos(lista('CONFIRMADO')), { hoy })).toBeNull();
  expect(vistaDeCarga(saldos(null), { hoy })).toBeNull();
});

it('no pregunta por un período pasado, con montos ocultos ni si el saldo ya es el real', () => {
  expect(vistaDeCarga(saldos(lista('ESTIMADO'), { fechaFin: '2026-11-30' }), { hoy })).toBeNull();
  expect(vistaDeCarga(saldos(lista('ESTIMADO')), { hoy, showValues: false })).toBeNull();
  expect(vistaDeCarga(saldos(lista('ESTIMADO'), { dineroEnCuentaFuente: 'mp' }), { hoy })).toBeNull();
});

it('explica qué pasa con el saldo que se carga', () => {
  const s = { dineroEnCuenta: 1000, reservado: 200 };
  const f = (n) => `$${n}`;
  expect(efectoSaldoReal({ dinero: 700, reservado: 500 }, s, f)).toBe('Coincide con la app');
  expect(efectoSaldoReal({ dinero: 1300, reservado: 200 }, s, f)).toBe('Se suman $300 a tu saldo inicial');
  expect(efectoSaldoReal({ dinero: 400, reservado: 200 }, s, f)).toBe('Son $600 menos que en la app');
});

it('mes alcanzado, en hora argentina', () => {
  expect(mesDeCarga('2025-11-01T02:00:00Z')).toBe('oct 2025');
  expect(mesDeCarga(null)).toBe('');
});

it('el control se muestra después de una diferencia y antes de la pregunta', () => {
  const control = { revisadoEn: '2026-12-30T17:05:00Z', problemas: [{ tipo: 'REPETIDO' }] };
  expect(vistaDeCarga(saldos(null, { control }), { hoy })).toBe('control');
  expect(vistaDeCarga(saldos(lista('ESTIMADO'), { control }), { hoy })).toBe('control');
  expect(vistaDeCarga(saldos(lista('REVISAR'), { control }), { hoy })).toBe('revisar');
  expect(vistaDeCarga(saldos(null, { control: { ...control, problemas: [] } }), { hoy })).toBeNull();
  expect(vistaDeCarga(null, { hoy })).toBeNull();
});

it('textos del control', () => {
  const f = (n) => `$${n}`;
  const dia = new Date('2026-12-30T15:00:00Z');
  expect(textoProblema({ tipo: 'REPETIDO', monto: 361, fecha: '2026-04-13T15:00:00Z' }, f, dia)).toBe('¿Repetido? $361 · 13 abr');
  expect(textoProblema({ tipo: 'NEGATIVO', saldo: 'Pesos', monto: -50, fecha: '2025-04-13T15:00:00Z' }, f, dia)).toBe('Pesos en $-50 · 13 abr 2025');
  expect(textoProblema({ tipo: 'NEGATIVO', saldo: 'Reservado', monto: -50, fecha: dia }, f, dia)).toBe('Reservado en $-50');
  expect(textoAlDia({ revisadoEn: '2026-12-30T17:05:00Z', problemas: [] })).toMatch(/^Al día · 30 dic.* 14:05$/);
  expect(textoAlDia({ revisadoEn: dia, problemas: [{}] })).toBeNull();
  expect(textoAlDia(null)).toBeNull();
});
