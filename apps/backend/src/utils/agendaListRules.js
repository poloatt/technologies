/**
 * Reglas de estado para filtrar en el servidor (alineado con @shared/utils/agendaRules).
 */

export function isTaskCompleted(t) {
  if (!t) return false;
  if (t.completada === true || t.completada === 'true') return true;
  if (String(t.estado || '').toUpperCase() === 'COMPLETADA') return true;
  const gCompleted = t.googleTasksSync?.completed;
  if (gCompleted instanceof Date) return !Number.isNaN(gCompleted.getTime());
  if (typeof gCompleted === 'string' && gCompleted.trim()) return true;
  return false;
}

export function isTaskCancelled(t) {
  if (!t) return false;
  return String(t.estado || '').toUpperCase() === 'CANCELADA';
}
