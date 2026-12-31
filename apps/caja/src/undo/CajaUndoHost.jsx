import { useEffect, useRef } from 'react';
import clienteAxios from '@shared/config/axios';
import { snackbar } from '@shared/components/common';
import { useActionHistory } from '@shared/context/ActionHistoryContext';
import { clearApiCache } from '@shared/hooks/useAPI';
import { CAJA_UNDO_SCOPE } from './cajaUndoPlan.js';
import { CajaUndoError, installCajaUndoRecorder, isRetryableUndoError, revertCajaAction } from './cajaUndoClient.js';

const ALIASES_KEY = 'Caja:undoIdAliases';

function loadAliases() {
  try {
    return new Map(JSON.parse(localStorage.getItem(ALIASES_KEY)) || []);
  } catch {
    return new Map();
  }
}

function saveAliases(aliases) {
  try {
    localStorage.setItem(ALIASES_KEY, JSON.stringify([...aliases].slice(-50)));
  } catch {
    // Sin espacio: solo afecta a deshacer varios pasos después de recargar
  }
}

/** Deshacer de toda Caja: anota los cambios y revierte cuando se toca el botón. */
export default function CajaUndoHost({ onReverted }) {
  const { addAction } = useActionHistory();
  const onRevertedRef = useRef(onReverted);
  onRevertedRef.current = onReverted;
  const queueRef = useRef(Promise.resolve());

  useEffect(() => installCajaUndoRecorder(clienteAxios, addAction), [addAction]);

  useEffect(() => {
    const revert = async (action) => {
      const aliases = loadAliases();
      try {
        await revertCajaAction(clienteAxios, action, aliases);
        saveAliases(aliases);
        clearApiCache();
        snackbar.success(`Se deshizo: ${action.description}`);
        onRevertedRef.current?.();
      } catch (error) {
        console.error('Error al deshacer:', error);
        if (isRetryableUndoError(error)) addAction(action);
        const reason = error instanceof CajaUndoError
          ? error.message
          : error.response?.data?.message || error.response?.data?.error;
        snackbar.error(`No se pudo deshacer: ${reason || 'probá de nuevo'}`);
      }
    };

    const onUndo = (event) => {
      const action = event.detail;
      if (action?.scope !== CAJA_UNDO_SCOPE) return;
      // De a una y en orden, aunque se toque varias veces seguidas
      queueRef.current = queueRef.current.then(() => revert(action));
    };
    window.addEventListener('undoAction', onUndo);
    return () => window.removeEventListener('undoAction', onUndo);
  }, [addAction]);

  return null;
}
