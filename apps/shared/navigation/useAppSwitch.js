import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { getCurrentAppKey, navigateToApp } from '../utils/navigationUtils';

/**
 * Cambio de app desde el footer o la barra lateral. Mientras se baja la pantalla nueva sigue a la vista
 * la anterior: `pendingAppKey` permite marcar enseguida la app elegida.
 */
export function useAppSwitch() {
  const navigate = useNavigate();
  const { key } = useLocation();
  const [pendingAppKey, setPendingAppKey] = useState(null);

  useEffect(() => setPendingAppKey(null), [key]);

  const switchApp = useCallback((appKey, homePath) => {
    // Un segundo toque durante la espera no debe llevar al inicio de la app
    if (appKey === pendingAppKey) return;
    if (appKey !== getCurrentAppKey()) setPendingAppKey(appKey);
    navigateToApp(navigate, appKey, homePath);
  }, [navigate, pendingAppKey]);

  return { pendingAppKey, activeAppKey: pendingAppKey || getCurrentAppKey(), switchApp };
}
