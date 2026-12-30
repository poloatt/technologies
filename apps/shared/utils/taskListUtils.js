function dayKeyFromTaskDate(value) {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Elimina filas duplicadas con el mismo _id (p. ej. paginación o sync).
 */
export function dedupeTasksById(tasks = []) {
  const seen = new Set();
  return (Array.isArray(tasks) ? tasks : []).filter((t) => {
    const id = String(t?._id ?? t?.id ?? '');
    if (!id || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

/**
 * Turno de una serie que se llevó a otro día: su clave (`serie|YYYY-MM-DD`) guarda el original.
 * Es una tarea por sí misma: ni otro turno la oculta ni ella ocupa el lugar del de ese día.
 * En el backlog, sin fechas, siempre lo es.
 */
export function isMovedOccurrence(task) {
  if (task?.serieId && !task.fechaInicio && !task.fechaVencimiento) return true;
  const original = String(task?.serieOcurrencia || '').split('|')[1];
  if (!original) return false;
  return ![task.fechaInicio, task.fechaVencimiento].filter(Boolean).some((value) => {
    const date = new Date(value);
    return dayKeyFromTaskDate(date) === original || date.toISOString().slice(0, 10) === original;
  });
}

const estadoOf = (task) => String(task?.estado || '').toUpperCase();
const isOpenRow = (task) => !task?.completada && !['COMPLETADA', 'CANCELADA'].includes(estadoOf(task));
const hasGoogleRow = (task) => Boolean(task?.googleTasksSync?.googleTaskId);
const taskTime = (task) => new Date(task?.fechaVencimiento || task?.fechaInicio || NaN).getTime();

/**
 * Una fila por serie y día, con preferencia por la de Google. El turno que Google tiene abierto
 * reemplaza a los pendientes anteriores que solo existen en Foco; uno ya hecho no oculta nada.
 * Las ocurrencias virtuales (una por día desde el backend) no se colapsan.
 */
export function dedupeSerieTasksForList(tasks = []) {
  const list = dedupeTasksById(tasks);
  const inSerie = (t) => Boolean(t?.serieId) && !t.virtual;
  const serieOf = (t) => String(t.serieId?._id ?? t.serieId);
  const dayOf = (t) => [
    serieOf(t),
    dayKeyFromTaskDate(t.fechaVencimiento || t.fechaInicio),
    estadoOf(t) === 'CANCELADA',
  ].join('|');
  const openInGoogle = new Map();
  const keptByDay = new Map();

  for (const t of list) {
    if (!inSerie(t)) continue;
    const sid = serieOf(t);
    if (hasGoogleRow(t) && isOpenRow(t) && !Number.isNaN(taskTime(t))) {
      openInGoogle.set(sid, Math.min(openInGoogle.get(sid) ?? Infinity, taskTime(t)));
    }
    if (isMovedOccurrence(t)) continue;
    const kept = keptByDay.get(dayOf(t));
    if (!kept || (hasGoogleRow(t) && !hasGoogleRow(kept))) keptByDay.set(dayOf(t), t);
  }

  return list.filter((t) => {
    if (!inSerie(t) || isMovedOccurrence(t)) return true;
    if (keptByDay.get(dayOf(t)) !== t) return false;
    const replaced = isOpenRow(t) && !hasGoogleRow(t) && taskTime(t) < openInGoogle.get(serieOf(t));
    return !replaced;
  });
}

export function normalizeTaskList(tasks = []) {
  return dedupeSerieTasksForList(dedupeTasksById(tasks));
}
