/**
 * Modo de compilación. `apps/foco`, la app única, define `VITE_APP_MODE=unificada` en su vite.config.js.
 * Caja y Pulso publicadas por separado no lo definen.
 */
export const isUnifiedApp = import.meta.env?.VITE_APP_MODE === 'unificada';
