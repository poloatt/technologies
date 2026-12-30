export const OPEN_HABITS_MANAGER_EVENT = 'openHabitsManager';

/** @deprecated Use OPEN_HABITS_MANAGER_EVENT */
export const LEGACY_OPEN_HABIT_TEMPLATES_EVENT = 'openHabitTemplates';

/** `create`: abre directamente el diálogo para crear un hábito o una rutina. */
export function dispatchOpenHabitsManager({ create = false } = {}) {
  window.dispatchEvent(new CustomEvent(OPEN_HABITS_MANAGER_EVENT, { detail: { create } }));
}

export function listenOpenHabitsManager(handler) {
  window.addEventListener(OPEN_HABITS_MANAGER_EVENT, handler);
  window.addEventListener(LEGACY_OPEN_HABIT_TEMPLATES_EVENT, handler);
  return () => {
    window.removeEventListener(OPEN_HABITS_MANAGER_EVENT, handler);
    window.removeEventListener(LEGACY_OPEN_HABIT_TEMPLATES_EVENT, handler);
  };
}
