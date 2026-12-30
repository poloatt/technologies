import { formatArDateKey } from './arDate.js';

/**
 * Google Tasks solo maneja días, sin hora ni zona. Se cuentan en la de la app y no en la del
 * servidor: en UTC, una tarea de las 21:00 ya es del día siguiente.
 */
export const DAY_MS = 24 * 60 * 60 * 1000;

/** «2027-05-10», o null si la fecha no es válida. */
export function appDay(value) {
  const date = value == null ? null : new Date(value);
  return date && !Number.isNaN(date.getTime()) ? formatArDateKey(date) : null;
}

/** Lleva una fecha a otro día sin cambiar su hora. */
export function moveToAppDay(value, day) {
  return new Date(new Date(value).getTime() + Date.parse(day) - Date.parse(appDay(value)));
}
