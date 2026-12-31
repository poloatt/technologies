import { BankConnection, calcularProximaSincronizacion } from '../BankConnection.js';

const ar = (texto) => new Date(`${texto}-03:00`);
const vence = (fin, frecuencia = 'DIARIA') => calcularProximaSincronizacion(frecuencia, ar(fin));

describe('calcularProximaSincronizacion', () => {
  it('una corrida que termina 6:09 queda vencida para el cron de las 6:00 siguiente', () => {
    expect(vence('2026-12-30T06:09:10')).toEqual(ar('2026-12-31T00:00:00'));
  });

  it('el cron diario del sábado no bloquea el semanal del domingo a las 2:00', () => {
    expect(vence('2026-12-26T06:09:00').getTime()).toBeLessThan(ar('2026-12-27T02:00:00').getTime());
  });

  it('no vuelve a vencer el mismo día', () => {
    expect(vence('2026-12-27T02:10:00').getTime()).toBeGreaterThan(ar('2026-12-27T06:00:00').getTime());
  });

  it('usa el día argentino aunque en UTC ya sea el siguiente', () => {
    expect(vence('2026-12-30T22:30:00')).toEqual(ar('2026-12-31T00:00:00'));
  });

  it('respeta frecuencia semanal y mensual', () => {
    expect(vence('2026-12-01T06:09:00', 'SEMANAL')).toEqual(ar('2026-12-08T00:00:00'));
    expect(vence('2026-12-01T06:09:00', 'MENSUAL')).toEqual(ar('2026-12-31T00:00:00'));
  });

  it('actualizarSincronizacion guarda la próxima fecha calculada', async () => {
    const conexion = new BankConnection({ tipo: 'MERCADOPAGO', nombre: 'MP' });
    conexion.save = async () => conexion;
    await conexion.actualizarSincronizacion('EXITOSA');
    const { ultimaSincronizacion, proximaSincronizacion } = conexion.configuracion;
    expect(proximaSincronizacion).toEqual(calcularProximaSincronizacion('DIARIA', ultimaSincronizacion));
  });
});
