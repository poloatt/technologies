const isDone = ({ completada, estado } = {}) => (
  completada === true || String(estado || '').toUpperCase() === 'COMPLETADA'
);

/**
 * Fecha de completado al guardar una tarea.
 * @returns {Date|null|undefined} undefined = no tocar el campo; null = dejó de estar completada
 */
export function resolveCompletionDate({ before, after, googleCompleted = null, now = new Date() }) {
  if (isDone(before) === isDone(after)) return undefined;
  if (!isDone(after)) return null;
  const fromGoogle = googleCompleted ? new Date(googleCompleted) : null;
  return fromGoogle && !Number.isNaN(fromGoogle.getTime()) ? fromGoogle : now;
}
