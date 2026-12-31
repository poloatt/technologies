import {
  CAJA_UNDO_ENTITIES,
  buildUndoAction,
  matchCajaWrite,
  recordId,
} from './cajaUndoPlan.js';

const ORIGINAL_TIMEOUT_MS = 4000;

/**
 * Anota en el historial cada cambio que Caja guarda, desde cualquier pantalla.
 * Antes de editar o eliminar lee el valor anterior; si no puede leerlo, el cambio
 * se guarda igual y no se ofrece deshacerlo.
 *
 * @returns {() => void} deja de anotar
 */
export function installCajaUndoRecorder(client, onAction) {
  const requestId = client.interceptors.request.use(async (config) => {
    // `undoWrite` ya está si es un reintento por sesión vencida
    if (config.skipUndo || config.undoWrite) return config;
    const write = matchCajaWrite(config);
    if (!write) return config;

    let original = null;
    if (write.id) {
      try {
        const response = await client.get(`/api/${write.resource}/${write.id}`, { timeout: ORIGINAL_TIMEOUT_MS });
        original = response.data;
      } catch {
        return config;
      }
    }
    config.undoWrite = { write, original };
    return config;
  });

  const responseId = client.interceptors.response.use((response) => {
    const pending = response.config?.undoWrite;
    if (pending) {
      // Un reintento pasa dos veces por acá: se anota una sola
      delete response.config.undoWrite;
      const action = buildUndoAction({ ...pending, result: response.data });
      if (action) onAction(action);
    }
    return response;
  });

  return () => {
    client.interceptors.request.eject(requestId);
    client.interceptors.response.eject(responseId);
  };
}

export class CajaUndoError extends Error {}

async function assertCuentaSinMovimientos(client, id) {
  const { data } = await client.get(`/api/transacciones/by-cuenta/${id}`, { params: { limit: 1 } });
  const docs = data?.docs || data?.transacciones || (Array.isArray(data) ? data : []);
  if (docs.length) throw new CajaUndoError('La cuenta ya tiene movimientos: no se puede quitar');
}

/** Segunda escritura para lo que la API recalcula al guardar (cuotas de un contrato). */
async function writeAfterFields(client, spec, url, payload, options) {
  const rest = Object.fromEntries((spec.after || []).filter((key) => payload[key]).map((key) => [key, payload[key]]));
  if (Object.keys(rest).length) await client.put(url, rest, options);
}

/**
 * Revierte una acción del historial.
 *
 * @param {Map<string, string>} idAliases — id anterior → id nuevo de lo que se recreó
 */
export async function revertCajaAction(client, action, idAliases = new Map()) {
  const spec = CAJA_UNDO_ENTITIES[action.resource];
  if (!spec) throw new CajaUndoError('Esta acción no se puede deshacer');
  const base = `/api/${action.resource}`;
  const id = idAliases.get(action.entityId) || action.entityId;
  const options = { skipUndo: true };

  if (action.type === 'CREATE') {
    if (action.resource === 'cuentas') await assertCuentaSinMovimientos(client, id);
    try {
      await client.delete(`${base}/${id}`, options);
    } catch (error) {
      // Ya no existe: es lo que se quería
      if (error.response?.status !== 404) throw error;
    }
    return;
  }

  if (action.type === 'UPDATE') {
    try {
      await client.put(`${base}/${id}`, action.originalData, options);
      await writeAfterFields(client, spec, `${base}/${id}`, action.originalData, options);
    } catch (error) {
      if (error.response?.status === 404) throw new CajaUndoError('El registro ya no existe');
      throw error;
    }
    return;
  }

  const { data } = await client.post(base, action.originalData, options);
  const newId = recordId(data);
  if (newId && newId !== action.entityId) idAliases.set(action.entityId, newId);
  await writeAfterFields(client, spec, `${base}/${newId || id}`, action.originalData, options);
}

/** ¿Vale la pena volver a intentarlo? Un rechazo de la API se repetiría siempre. */
export function isRetryableUndoError(error) {
  if (error instanceof CajaUndoError) return false;
  const status = error?.response?.status;
  return !status || status === 401 || status >= 500;
}
