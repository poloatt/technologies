import React, { useCallback, useRef } from 'react';
import { useSnackbar } from 'notistack';
import { useResponsive } from '@shared/hooks';
import { useValuesVisibility } from '@shared/context/ValuesVisibilityContext';
import TareaQuickMenu from '../components/TareaQuickMenu';
import TareaDelegateDialog from '../components/TareaDelegateDialog';
import { useTareaDetailActions } from './useTareaDetailActions';
import { buildTareaActionsToolbarProps } from './buildTareaActionsToolbarProps';
import { syncTareaToGoogleInBackground } from '../form';

/**
 * Acciones rápidas de una tarea: un toque en móvil, clic derecho en escritorio.
 */
export default function TareaActionsPopover({
  open,
  anchorEl,
  position,
  onClose,
  tarea,
  onEdit,
  onDelete,
  updateWithHistory,
  onUpdateEstado,
  onRefreshData,
}) {
  const { enqueueSnackbar } = useSnackbar();
  const { isMobile } = useResponsive();
  const { maskText, showValues } = useValuesVisibility();
  const tareaRef = useRef(tarea);
  if (tarea) tareaRef.current = tarea;

  const actions = useTareaDetailActions({
    tarea: tarea || tareaRef.current,
    updateWithHistory,
    onUpdateEstado,
    onRefreshData,
  });

  // Al cerrarse sigue mostrando la última, mientras dura la animación
  const activeTarea = tarea || tareaRef.current;

  const handleDelete = useCallback(async (id) => {
    await onDelete?.(id);
  }, [onDelete]);

  const handleEdit = useCallback(() => {
    onEdit?.(tarea || tareaRef.current);
  }, [onEdit, tarea]);

  const handleGoogleSync = useCallback(async () => {
    const t = tarea || tareaRef.current;
    if (!t?._id) return;

    let target = t;
    if (!t.googleTasksSync?.enabled) {
      try {
        const updated = await updateWithHistory(
          t._id,
          {
            googleTasksSync: {
              ...(t.googleTasksSync || {}),
              enabled: true,
              needsSync: true,
              syncStatus: 'pending',
            },
          },
          t,
        );
        target = updated || {
          ...t,
          googleTasksSync: {
            ...(t.googleTasksSync || {}),
            enabled: true,
            needsSync: true,
          },
        };
        if (onUpdateEstado && updated) onUpdateEstado(updated);
      } catch (err) {
        enqueueSnackbar(
          err?.response?.data?.error || err?.message || 'No se pudo activar sync con Google',
          { variant: 'error' },
        );
        return;
      }
    }

    syncTareaToGoogleInBackground(target, {
      onSynced: () => {
        enqueueSnackbar('Sincronizada con Google Tasks', { variant: 'success' });
        onRefreshData?.();
      },
      onError: (err) => {
        enqueueSnackbar(
          err?.response?.data?.error || err?.message || 'No se pudo sincronizar con Google',
          { variant: 'error' },
        );
      },
    });
  }, [tarea, updateWithHistory, onUpdateEstado, enqueueSnackbar, onRefreshData]);

  // Cierra ya y guarda después: el resultado se ve en la lista y en el aviso
  const closeAnd = (fn) => (...args) => {
    onClose?.();
    return fn?.(...args);
  };

  if (!activeTarea) return null;

  const excludeOwnerIds = [
    activeTarea.usuario?._id || activeTarea.usuario,
    ...(actions.ownersLocal || []).map((o) => o?._id || o?.id || o),
  ].filter(Boolean);

  const toolbarProps = buildTareaActionsToolbarProps({
    tarea: activeTarea,
    actions,
    onEdit: handleEdit,
    onDelete: onDelete ? handleDelete : undefined,
    onGoogleSync: closeAnd(handleGoogleSync),
    googleTasksSync: activeTarea.googleTasksSync,
    wrap: closeAnd,
  });
  toolbarProps.onDelegate = closeAnd(actions.handleDelegate);

  return (
    <>
      <TareaQuickMenu
        open={open}
        onClose={onClose}
        isMobile={isMobile}
        anchorEl={anchorEl}
        position={position}
        title={showValues ? activeTarea.titulo : maskText(activeTarea.titulo)}
        actionProps={toolbarProps}
        onReschedule={closeAnd(actions.handleReschedule)}
      />
      <TareaDelegateDialog
        open={actions.delegateOpen}
        onClose={() => actions.setDelegateOpen(false)}
        onSelect={async (user) => {
          await actions.handleAddOwner(user);
        }}
        excludeIds={excludeOwnerIds}
      />
    </>
  );
}
