/** Qué secciones de «Luego» están abiertas: las cercanas, salvo lo que el usuario haya cambiado. */
export const UPCOMING_SECTIONS_KEY = 'foco_luego_secciones';

const ABIERTAS = ['siguiente', 'semana'];

/** Abiertas al entrar: «Mañana» y «Esta semana» o, si no hay ninguna de las dos, la primera. */
export function isUpcomingOpenByDefault(key, keys) {
  return ABIERTAS.some((k) => keys.includes(k)) ? ABIERTAS.includes(key) : key === keys[0];
}

/** Lo que el usuario abrió o cerró en este dispositivo: { [sección]: abierta }. */
export function readUpcomingChoices() {
  try {
    const saved = JSON.parse(localStorage.getItem(UPCOMING_SECTIONS_KEY));
    return saved && typeof saved === 'object' ? saved : {};
  } catch {
    return {};
  }
}

export function saveUpcomingChoices(choices) {
  try {
    localStorage.setItem(UPCOMING_SECTIONS_KEY, JSON.stringify(choices));
  } catch {
    // Sin almacenamiento, la elección dura lo que la pantalla
  }
}
