/** Configuración centralizada PWA — fuente única para UI compartida (manifests viven en cada app). */

export const PWA_DISMISS_KEY = 'attadia_pwa_install_dismissed';

/** Metadatos por app para banners, preferencias y taskbar. */
export const PWA_APPS = {
  caja: { label: 'Caja', themeColor: '#16a34a' },
  foco: { label: 'Foco', themeColor: '#2563eb' },
  pulso: { label: 'Pulso', themeColor: '#dc2626' },
};

export function getPwaAppMeta(appKey) {
  return PWA_APPS[appKey] || {};
}

/**
 * Aviso «Caja ahora está en Foco» en las Caja y Pulso instaladas.
 * Pasarlo a true recién cuando foco.attadia.com publique la app única.
 * Para verlo antes: compilar Caja o Pulso con VITE_AVISO_FOCO=1.
 */
const AVISO_FOCO_ACTIVO = false;
export const showMovedToFoco = AVISO_FOCO_ACTIVO || import.meta.env?.VITE_AVISO_FOCO === '1';
