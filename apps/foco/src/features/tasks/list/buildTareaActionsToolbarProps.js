/**
 * Props compartidas de las acciones para DetailPopup y ActionsPopover.
 * `wrap(fn, key)` envuelve cada acción, p. ej. para cerrar la vista.
 */
export function buildTareaActionsToolbarProps({
  tarea,
  actions,
  onEdit,
  onDelete,
  onAttach,
  onGoogleSync,
  syncingToGoogle = false,
  googleTasksSync,
  wrap = (fn) => fn,
}) {
  if (!tarea) return null;

  return {
    tarea: {
      ...tarea,
      prioridad: actions.prioridadLocal ?? tarea.prioridad,
      estado: actions.estadoLocal ?? tarea.estado,
      owners: actions.ownersLocal ?? tarea.owners,
    },
    onEdit: onEdit ? wrap(onEdit) : undefined,
    onDelete: onDelete ? wrap(onDelete) : undefined,
    onDelegate: actions.handleDelegate,
    onTogglePriority: actions.handleTogglePriority
      ? wrap(actions.handleTogglePriority)
      : undefined,
    onAttach,
    onComplete: actions.handleComplete ? wrap(actions.handleComplete, 'complete') : undefined,
    onReactivate: actions.handleReactivate ? wrap(actions.handleReactivate, 'reactivate') : undefined,
    onCancel: actions.handleCancel ? wrap(actions.handleCancel, 'cancel') : undefined,
    onSendToBacklog: actions.handleSendToBacklog ? wrap(actions.handleSendToBacklog, 'backlog') : undefined,
    onGoogleSync,
    syncingToGoogle,
    googleTasksSync,
  };
}
