import { HABIT_SECTIONS } from './habitSectionIds.js';

/**
 * Claves de guardado: las base más las que el usuario creó en versiones anteriores.
 */
export function resolveHabitSections(customSections = []) {
  const customIds = (customSections || [])
    .map((section) => section?.id)
    .filter((id) => id && !HABIT_SECTIONS.includes(id));
  return [...HABIT_SECTIONS, ...customIds];
}
