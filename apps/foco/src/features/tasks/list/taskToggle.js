/** Guardado inmediato en pantalla de completar/reabrir. Sin React, para poder probarlo aparte. */

const RETRY_DELAY_MS = 1500;
const GATEWAY_ERRORS = [502, 503, 504];

/** Cambios en pantalla que el servidor todavía no confirmó, por id de tarea. */
const pending = new Map();

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** El servidor no llegó a responder: reiniciándose, desplegándose o sin conexión. */
export function isServerUnreachable(error) {
  if (error?.cancelado) return false;
  if (!error?.response) return true;
  const { status, data } = error.response;
  // En local, el proxy de Vite responde 500 vacío mientras el servidor se reinicia
  return GATEWAY_ERRORS.includes(status) || (status === 500 && !data);
}

/** Guarda y, si el servidor no respondía, insiste. Solo para guardados que se pueden repetir sin efecto. */
export async function saveWithRetry(save, { delays = [1500, 4000, 8000] } = {}) {
  for (let i = 0; ; i += 1) {
    try {
      return await save();
    } catch (error) {
      if (i >= delays.length || !isServerUnreachable(error)) throw error;
      await wait(delays[i]);
    }
  }
}

export function buildToggle(tarea, completar, now = new Date()) {
  const changes = { estado: completar ? 'COMPLETADA' : 'PENDIENTE', completada: completar };
  if (tarea.subtareas?.length > 0) {
    changes.subtareas = tarea.subtareas.map((st) => ({ ...st, completada: completar }));
  }
  return {
    changes,
    optimistic: { ...tarea, ...changes, completadaEn: completar ? now.toISOString() : null },
  };
}

/**
 * Muestra el cambio ya, lo guarda y, si falla, vuelve atrás.
 * Devuelve la tarea guardada, o null si esa tarea ya se estaba guardando. Lanza si no se pudo guardar.
 */
export async function toggleTask(tarea, completar, { save, apply, refresh, retryDelay = RETRY_DELAY_MS }) {
  if (pending.has(tarea._id)) return null;
  const { changes, optimistic } = buildToggle(tarea, completar);
  pending.set(tarea._id, optimistic);
  apply?.(optimistic);

  let saved;
  try {
    try {
      saved = await save(changes);
    } catch (error) {
      // Repetirlo es inocuo: se manda el estado final, no «cambiar»
      if (!isServerUnreachable(error)) throw error;
      await wait(retryDelay);
      saved = await save(changes);
    }
  } catch (error) {
    pending.delete(tarea._id);
    apply?.(tarea);
    throw error;
  }
  pending.delete(tarea._id);
  apply?.(saved);

  // En segundo plano y solo con el último: lo recargado no trae los cambios aún sin guardar
  if (refresh && pending.size === 0) {
    Promise.resolve(refresh())
      .then(() => pending.forEach((task) => apply?.(task)))
      .catch((error) => console.error('Error al recargar tras cambiar el estado:', error));
  }
  return saved;
}
