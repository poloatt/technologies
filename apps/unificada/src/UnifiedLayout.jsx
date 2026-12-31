import React, { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Layout } from '@shared/layouts/Layout';
import { rememberLastAppPath } from '@shared/navigation/lastAppPath.js';
import { findAppKeyForPath, preloadOtherApps } from '@shared/utils/navigationUtils';
import CajaSetupHost from '@caja/toolbar/CajaSetupHost.jsx';
import { useTrackCajaHistory } from '@caja/toolbar/cajaHistory.js';
import CajaUndoHost from '@caja/undo/CajaUndoHost.jsx';
import RobinButton from './RobinButton.jsx';

/** Un solo Layout para las tres apps: al cambiar de una a otra no se vuelve a montar. */
export default function UnifiedLayout() {
  const { pathname, search } = useLocation();
  const appKey = findAppKeyForPath(pathname);
  const inCaja = appKey === 'caja';
  useTrackCajaHistory();

  useEffect(() => {
    rememberLastAppPath(appKey, `${pathname}${search}`);
  }, [appKey, pathname, search]);

  useEffect(() => preloadOtherApps(), []);

  // Al deshacer en Caja, la pantalla se vuelve a montar para leer los datos restaurados
  const [undoVersion, setUndoVersion] = useState(0);
  const handleReverted = useCallback(() => setUndoVersion((version) => version + 1), []);

  return (
    <>
      {inCaja && <CajaUndoHost onReverted={handleReverted} />}
      <Layout key={`layout-${undoVersion}`} bottomNavExtra={<RobinButton />} />
      {inCaja && <CajaSetupHost key={`setup-${undoVersion}`} />}
    </>
  );
}
