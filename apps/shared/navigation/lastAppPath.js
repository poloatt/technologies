/** Última app usada y última pantalla de cada una (solo app única). Dura lo que la pestaña. */
const STORAGE_KEY = 'unificada:lastAppPath';

function read() {
  try {
    return JSON.parse(sessionStorage.getItem(STORAGE_KEY)) || {};
  } catch {
    return {};
  }
}

export function rememberLastAppPath(appKey, path) {
  if (!appKey || !path) return;
  try {
    const paths = { ...read().paths, [appKey]: path };
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ appKey, paths }));
  } catch {
    // Sin almacenamiento: el footer abre la pantalla inicial de cada app
  }
}

export function getLastAppPath(appKey) {
  return read().paths?.[appKey] || null;
}

/** App desde la que se abrió una pantalla común, como Configuración. */
export function getLastAppKey() {
  return read().appKey || null;
}

/** Al cerrar sesión: las rutas pueden llevar ids en los filtros. */
export function clearLastAppPaths() {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignorar
  }
}
