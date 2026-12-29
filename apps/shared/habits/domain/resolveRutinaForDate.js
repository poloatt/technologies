import { formatDateForAPI, getNormalizedToday, parseAPIDate } from '../../utils/dateUtils.js';

/**
 * Busca la rutina del día en contexto con comparación de fecha robusta.
 * Nunca devuelve la de otro día: lo marcado se guardaría en la fecha equivocada.
 */
export function resolveRutinaForDate({ rutina, rutinas, targetDate }) {
  const resolvedTargetDate = targetDate || getNormalizedToday();
  const targetDateStr = formatDateForAPI(resolvedTargetDate);

  const sameDay = (r) => {
    if (!r?.fecha) return false;
    try {
      return formatDateForAPI(parseAPIDate(r.fecha)) === targetDateStr;
    } catch {
      return String(r.fecha).startsWith(targetDateStr);
    }
  };

  if (rutina && sameDay(rutina)) return rutina;

  const list = Array.isArray(rutinas) ? rutinas : [];
  return list.find(sameDay) ?? null;
}
