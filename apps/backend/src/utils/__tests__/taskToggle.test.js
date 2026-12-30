import { jest } from '@jest/globals';
import { buildToggle, isServerUnreachable, toggleTask } from '../../../../foco/src/features/tasks/list/taskToggle.js';

const tarea = { _id: 't1', titulo: 'Pagar', estado: 'PENDIENTE', completada: false, subtareas: [{ _id: 's', completada: false }] };
const httpError = (status) => Object.assign(new Error(`HTTP ${status}`), { response: { status } });
const flush = () => new Promise((resolve) => { setTimeout(resolve, 0); });

describe('completar y reabrir tareas', () => {
  test('completa también las subtareas y fecha el día en que se hizo', () => {
    const now = new Date('2026-12-29T15:00:00Z');
    const { changes, optimistic } = buildToggle(tarea, true, now);
    expect(changes).toEqual({ estado: 'COMPLETADA', completada: true, subtareas: [{ _id: 's', completada: true }] });
    expect(optimistic).toMatchObject({ titulo: 'Pagar', completada: true, completadaEn: now.toISOString() });
    expect(buildToggle(optimistic, false).optimistic.completadaEn).toBeNull();
  });

  test('se ve antes de que el servidor responda, y no espera la recarga', async () => {
    let responder;
    const apply = jest.fn();
    const refresh = jest.fn(() => new Promise(() => {}));
    const result = toggleTask(tarea, true, {
      save: () => new Promise((resolve) => { responder = resolve; }), apply, refresh,
    });
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply.mock.calls[0][0].completada).toBe(true);
    const saved = { ...tarea, completada: true };
    responder(saved);
    await expect(result).resolves.toBe(saved);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  test('si el servidor rechaza el cambio, vuelve atrás sin reintentar', async () => {
    const apply = jest.fn();
    const save = jest.fn().mockRejectedValue(httpError(400));
    await expect(toggleTask(tarea, true, { save, apply, retryDelay: 0 })).rejects.toThrow('HTTP 400');
    expect(save).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenLastCalledWith(tarea);
  });

  test('un corte breve del servidor se reintenta una vez', async () => {
    const saved = { ...tarea, completada: true };
    const save = jest.fn().mockRejectedValueOnce(httpError(503)).mockResolvedValueOnce(saved);
    await expect(toggleTask(tarea, true, { save, retryDelay: 0 })).resolves.toBe(saved);
    expect(save).toHaveBeenCalledTimes(2);
  });

  test('un segundo clic mientras se guarda no manda otro pedido', async () => {
    let responder;
    const save = jest.fn(() => new Promise((resolve) => { responder = resolve; }));
    const first = toggleTask(tarea, true, { save });
    await expect(toggleTask(tarea, false, { save })).resolves.toBeNull();
    responder(tarea);
    await first;
    expect(save).toHaveBeenCalledTimes(1);
  });

  test('una recarga vieja no deshace lo que todavía se está guardando', async () => {
    let terminarRecarga;
    const apply = jest.fn();
    await toggleTask(tarea, true, {
      save: async () => tarea, apply, refresh: () => new Promise((resolve) => { terminarRecarga = resolve; }),
    });
    let responder;
    const refresh = jest.fn();
    const second = toggleTask({ ...tarea, _id: 't2' }, true, {
      save: () => new Promise((resolve) => { responder = resolve; }), apply, refresh,
    });
    apply.mockClear();
    terminarRecarga();
    await flush();
    expect(apply).toHaveBeenCalledWith(expect.objectContaining({ _id: 't2', completada: true }));
    responder({ _id: 't2' });
    await second;
  });

  test('distingue un corte de un rechazo', () => {
    expect(isServerUnreachable(new Error('Network'))).toBe(true);
    expect(isServerUnreachable(httpError(502))).toBe(true);
    expect(isServerUnreachable({ response: { status: 500, data: { error: 'Motivo' } } })).toBe(false);
    // El proxy local responde así mientras el servidor se reinicia
    expect(isServerUnreachable({ response: { status: 500, data: '' } })).toBe(true);
    expect(isServerUnreachable({ cancelado: true })).toBe(false);
  });
});
