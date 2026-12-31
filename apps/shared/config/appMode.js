/**
 * Modo de compilación. `apps/unificada` define `VITE_APP_MODE=unificada` en su vite.config.js.
 * No se deduce del dominio: la app Foco actual usa el mismo (foco.attadia.com) hasta el reemplazo.
 */
export const isUnifiedApp = import.meta.env?.VITE_APP_MODE === 'unificada';
