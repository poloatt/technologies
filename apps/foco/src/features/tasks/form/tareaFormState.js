/** Estado del formulario de tarea: qué cambió el usuario y qué llegó de afuera. Sin React. */

/** Lo que se guarda con el botón; estado y completada los cambian las acciones, que guardan solas. */
const EDITABLE_FIELDS = [
  'titulo', 'descripcion', 'tipo', 'allDay', 'fechaInicio', 'fechaFin', 'fechaVencimiento',
  'prioridad', 'objetivo', 'owners', 'subtareas', 'archivos', 'rrule',
];

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export function hasUnsavedChanges(base, current) {
  if (!base || !current) return false;
  return EDITABLE_FIELDS.some((field) => !same(base[field], current[field]))
    || Boolean(base.googleTasksSync?.enabled) !== Boolean(current.googleTasksSync?.enabled);
}

/** Lo que llega de una recarga entra solo en los campos que el usuario no tocó. */
export function mergeExternalChanges(base, current, incoming) {
  const merged = { ...current };
  Object.keys(incoming).forEach((field) => {
    if (same(base?.[field], current[field])) merged[field] = incoming[field];
  });
  return merged;
}

/** Ediciones que no se pudieron guardar, por tarea: el formulario ya se cerró y al reabrir vuelven. */
const failedDrafts = new Map();
export const keepFailedDraft = (id, draft) => failedDrafts.set(String(id), draft);
export const takeFailedDraft = (id) => {
  const draft = failedDrafts.get(String(id)) || null;
  failedDrafts.delete(String(id));
  return draft;
};
