import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

const ObjetivosDialog = React.lazy(() => import('./ObjetivosDialog'));

/**
 * Abre Objetivos con el evento `openObjetivos` (icono de la barra) o al llegar desde la antigua
 * ruta /objetivos. Al cerrar avisa con `tareasChanged`, porque desde ahí se editan tareas.
 */
export default function ObjetivosDialogHost() {
  const { pathname, state } = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const handleOpen = () => setOpen(true);
    window.addEventListener('openObjetivos', handleOpen);
    return () => window.removeEventListener('openObjetivos', handleOpen);
  }, []);

  useEffect(() => {
    if (!state?.openObjetivos) return;
    setOpen(true);
    navigate(pathname, { replace: true, state: null });
  }, [state, pathname, navigate]);

  const handleClose = useCallback(() => {
    setOpen(false);
    window.dispatchEvent(new CustomEvent('tareasChanged'));
  }, []);

  if (!open) return null;
  return (
    <Suspense fallback={null}>
      <ObjetivosDialog open onClose={handleClose} />
    </Suspense>
  );
}
