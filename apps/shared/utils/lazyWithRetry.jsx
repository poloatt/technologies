import React from 'react';

const RETRY_DELAY_MS = 800;
const CHUNK_ERROR = /dynamically imported module|Importing a module script failed|Unable to preload CSS|Loading chunk/i;

/** Sube cada vez que una pantalla con error se vuelve a intentar. */
let attempt = 0;

export function isChunkError(error) {
  return CHUNK_ERROR.test(String(error?.message || error || ''));
}

/** Habilita otra descarga de las pantallas que habían fallado. La llama ErrorBoundary al reintentar. */
export function allowChunkRetry() {
  attempt += 1;
}

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/**
 * Como React.lazy, pero una descarga fallida no queda guardada para siempre: reintenta una vez
 * y, si vuelve a fallar, de nuevo cuando la persona insiste o vuelve la conexión.
 * `.preload()` baja la pantalla antes de abrirla, sin avisar si falla.
 */
export function lazyWithRetry(load) {
  const loadTwice = () => load().catch((error) => {
    if (!isChunkError(error)) throw error;
    return wait(RETRY_DELAY_MS).then(load);
  });
  let failedAt = null;
  const create = () => React.lazy(() => loadTwice().catch((error) => {
    failedAt = attempt;
    throw error;
  }));
  let Current = create();

  function LazyScreen(props) {
    if (failedAt !== null && failedAt !== attempt) {
      failedAt = null;
      Current = create();
    }
    return <Current {...props} />;
  }
  LazyScreen.preload = () => { load().catch(() => {}); };
  return LazyScreen;
}
