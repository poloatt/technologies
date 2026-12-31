import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

/** Pathname visitado en cada posición del historial (índice que guarda React Router). */
const pathByIndex = new Map();

function currentIndex() {
  const idx = window.history.state?.idx;
  return Number.isInteger(idx) ? idx : null;
}

/** Registra cada pantalla visitada. Montar una sola vez, en el layout. */
export function useTrackCajaHistory() {
  const { key, pathname } = useLocation();
  useEffect(() => {
    const idx = currentIndex();
    if (idx != null) pathByIndex.set(idx, pathname);
  }, [key, pathname]);
}

/** ¿La entrada anterior del historial es `path`? */
export function cameFrom(path) {
  const idx = currentIndex();
  return idx != null && pathByIndex.get(idx - 1) === path;
}

/** Borra el `location.state` ya consumido sin perder el índice del historial. */
export function clearHistoryUserState() {
  window.history.replaceState({ ...window.history.state, usr: null }, document.title);
}
