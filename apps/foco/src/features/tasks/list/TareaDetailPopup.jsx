import React, { useEffect } from 'react';
import { isGoogleCalendarEvent } from '@shared/utils/agendaRules';
import TareaActions from '../components/TareaActions';
import TareaDelegateDialog from '../components/TareaDelegateDialog';
import TareaForm from '../form/TareaForm';
import { useTareaDetailActions } from './useTareaDetailActions';
import { buildTareaActionsToolbarProps } from './buildTareaActionsToolbarProps';

/**
 * Editable task detail popup: TareaForm + quick-action toolbar (TareaActions).
 * Desktop agenda uses half-screen positioning on the opposite column (Ahora ↔ Luego).
 */
export default function TareaDetailPopup({
  open,
  onClose,
  tarea,
  isMobile,
  agendaView = 'ahora',
  desktopHalfScreen = false,
  embedded = false,
  objetivos = [],
  onSubmit,
  onObjetivosUpdate,
  onDelete,
  updateWithHistory,
  onUpdateEstado,
  onRefreshData,
}) {
  const actions = useTareaDetailActions({
    tarea,
    updateWithHistory,
    onUpdateEstado,
    onRefreshData,
  });

  useEffect(() => {
    if (!tarea) return undefined;
    window.dispatchEvent(new CustomEvent('taskDetailOpenChanged', { detail: { open } }));
    return () => {
      window.dispatchEvent(new CustomEvent('taskDetailOpenChanged', { detail: { open: false } }));
    };
  }, [open, tarea]);

  if (!tarea) return null;

  const handleSubmit = (formData) => onSubmit?.(formData, tarea);

  const handleDelete = async (id) => {
    await onDelete?.(id);
    onClose();
  };

  const excludeOwnerIds = [
    tarea.usuario?._id || tarea.usuario,
    ...(actions.ownersLocal || []).map((o) => o?._id || o?.id || o),
  ].filter(Boolean);

  return (
    <>
      <TareaForm
        open={open}
        onClose={onClose}
        onSubmit={handleSubmit}
        initialData={{
          ...tarea,
          owners: actions.ownersLocal ?? tarea.owners,
          estado: actions.estadoLocal ?? tarea.estado,
        }}
        isEditing
        objetivos={objetivos}
        onObjetivosUpdate={onObjetivosUpdate}
        updateWithHistory={updateWithHistory}
        shell="detail"
        agendaView={agendaView}
        desktopHalfScreen={desktopHalfScreen}
        embedded={embedded}
        onDelegateRequest={actions.handleDelegate}
        actionsToolbar={isGoogleCalendarEvent(tarea) ? undefined : (syncProps) => {
          const props = buildTareaActionsToolbarProps({
            tarea,
            actions,
            onDelete: handleDelete,
            onAttach: syncProps.onAttach,
            onGoogleSync: syncProps.canGoogleSync ? syncProps.handleSyncToGoogle : undefined,
            syncingToGoogle: syncProps.syncingToGoogle,
            googleTasksSync: syncProps.googleTasksSync,
            // Terminada no queda nada por ver, salvo que haya algo sin guardar
            wrap: (fn, key) => (...args) => {
              if (key === 'complete' && !syncProps.isDirty) onClose();
              return fn(...args);
            },
          });
          // Delegar ya está en Owners, y cancelar se confunde con cerrar o eliminar: queda en el menú rápido
          return props ? <TareaActions {...props} onDelegate={undefined} onCancel={undefined} /> : null;
        }}
      />
      <TareaDelegateDialog
        open={actions.delegateOpen}
        onClose={() => actions.setDelegateOpen(false)}
        onSelect={actions.handleAddOwner}
        excludeIds={excludeOwnerIds}
      />
    </>
  );
}
