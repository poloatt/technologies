/**
 * Terminología unificada para Ahora/Luego en tareas y hábitos.
 * Glosario analítico: ver AGENDA_GLOSSARY.
 */

export const AGENDA_GLOSSARY = `
TAREAS (horizonte de fechas) — agendaRules.js
  Hoy: eventos, retrasadas y pendientes (getTasksForToday); otro día: getTasksForDay.
  Los eventos de Google Calendar son de solo lectura: ni se completan ni se atrasan.
  Luego: lo que vence después del día que se mira, por cercanía (getUpcomingGroups).
  Backlog: pendientes sin fecha (getBacklogTasks). En Google Tasks, las que no tienen fecha.

HÁBITOS DIARIOS — habitTimeLogic / habitVisibilityEngine
  Ahora: sin franja o franja actual; franjas retrasadas del mismo día.
  Luego: franjas futuras de hoy. Multi-franja (2+): puede haber 2 iconos en Ahora.
  Una sola franja: máximo 1 icono en Ahora (sin acumular por frecuencia).
  Repetición diaria = franja horaria (MAÑANA/TARDE/NOCHE). frecuencia define cuántas
  franjas puede tener el hábito; cada franja es un completado independiente en rutina.
  Carrusel y página Rutinas muestran badge de franja por repetición pendiente.

HÁBITOS PERIÓDICOS — habitVisibilityEngine.js / cadenciaUtils.js
  Deuda de cadencia: cuota del período pendiente tras día programado pasado (carry-over).
  Catch-up: completar en día no programado cuenta cuota; no altera diasSemana/diasMes.
  frecuencia === 1: Luego (no urgente); Ahora solo si isUrgentToday + ventana activa.
  Deuda en día no programado: siempre Luego en carrusel; Pendientes/Atrasados en Rutinas.
  frecuencia > 1: Ahora si ventana activa (adelanto); Luego si pasó ventana sin marcar hoy.

TRACKER / RUTINA — cadenciaUtils.debesMostrarHabitoEnFecha
  Vista cadencia hoy: «Ahora» (diarios de hoy + franjas + flexibles que el ritmo propone hoy);
  «Luego» colapsable con subsecciones floating (franjas futuras, días fijos semanales y
  plantilla de días sugeridos para flexibles N×/semana). Diarios no se proyectan a otros días.
  Flexibles: al saltar un día se recalcula cuota restante / días restantes.
`;

/** Grupos del listado expandido en /rutinas (registro diario). */
export const RUTINA_DAY_GROUP_COPY = {
  today: 'Hoy',
  notToday: 'No toca hoy',
  done: 'Hecho',
};

/** Título de la sección Hecho según el día; en el pasado, solo «Hecho». */
export const RUTINA_DONE_GROUP_COPY = {
  doneToday: 'Hecho hoy',
  doneBefore: 'Hecho antes',
};

/** Secciones dinámicas del bucket Diario en vista cadencia. */
export const DAILY_CADENCE_SECTION_COPY = {
  ahora: 'Ahora',
  sinHacer: 'Sin hacer',
  luego: 'Luego',
};

/** Vista de registro histórico (días pasados). */
export const RUTINA_HISTORICAL_COPY = {
  completionTooltip: (done, total) => `${done}/${total} completados ese día`,
};

/** Preview de días futuros (sin registro persistido). */
export const RUTINA_FUTURE_PREVIEW_COPY = {
  badge: 'Futuro',
  emptyTitle: 'Sin hábitos programados',
  emptyBody: 'No hay hábitos vinculados a este día según tu configuración actual.',
  completionTooltip: 'Vista previa — sin registro',
};

/** Configuración y runtime de rutinas. */
export const HABIT_CHAIN_COPY = {
  sectionTitle: 'Rutinas',
  noRoutine: 'Sin rutina',
  newRoutine: 'Nueva rutina',
  routineHint: 'Agrupa hábitos que suelen hacerse juntos',
  pickLabel: 'Hábitos a agregar',
  routineHabitsLabel: 'Hábitos de la rutina',
  addHabitsLabel: 'Hábitos a agregar',
  noHabitsAvailable: 'No hay otros hábitos disponibles para agregar.',
  selectedCount: (n) => `${n} seleccionado${n === 1 ? '' : 's'}`,
};

/** Títulos de la lista de Tareas y de los tramos de «Luego». */
export const TASK_HORIZON_COPY = { hoy: 'Ahora', dia: 'Tareas del día', luego: 'Luego', backlog: 'Backlog' };

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** Tramos de «Luego» vistos desde hoy, y desde otro día. */
const UPCOMING_GROUP_COPY = {
  siguiente: ['Mañana', 'Día siguiente'],
  semana: ['Esta semana', 'Resto de la semana'],
  semanaProxima: ['Semana que viene', 'Semana siguiente'],
  mesProximo: ['Mes que viene', 'Mes siguiente'],
  despues: ['Más adelante', 'Más adelante'],
};

/** Un tramo de mes que empieza con el mes ya empezado, porque las semanas cubren sus primeros días, es «Resto de enero». */
export function getUpcomingGroupCopy({ key, desde }, { fromToday = false } = {}) {
  if (key === 'mes' || (key === 'mesProximo' && desde.getDate() > 1)) return `Resto de ${MESES[desde.getMonth()]}`;
  return UPCOMING_GROUP_COPY[key][fromToday ? 0 : 1];
}

/** Turnos que siguen en una serie y todavía no son tareas. */
export const PLANNED_TURN_COPY = {
  label: 'previsto',
  count: (n) => `${n} previsto${n === 1 ? '' : 's'}`,
  hint: 'Turno previsto: se crea al completar el actual o cuando llega su día',
  more: (n) => `${n} más`,
};

export const HABIT_SLOT_COPY = {
  ahora: {
    label: 'Ahora',
    ariaLabel: 'Hábitos para ahora',
    regionAriaLabel: 'Hábitos para ahora',
  },
  luego: {
    label: 'Luego',
    ariaLabel: 'Hábitos para más tarde',
    regionAriaLabel: 'Hábitos para más tarde',
  },
};

export const HABIT_CAROUSEL_EMPTY_COPY = {
  ahora: 'Todo al día',
  luego: 'Nada pendiente para más tarde hoy',
};

export const HABIT_PERIODIC_COPY = {
  flexible: (n) => `Sin días fijos: completá ${n} veces cuando quieras esta semana`,
  flexibleHint: (n) => `Sin días elegidos: completá ${n} veces cuando quieras esta semana (una por día).`,
  fixed: 'Días fijos: solo los días elegidos',
  ahoraFlexible: 'Pendiente hoy en esta franja',
  luegoFlexible: 'Pendiente hoy, franja ya pasó',
  cadenciaDebt: 'Pendiente',
};

export function getHabitSlotCopy(mode) {
  return HABIT_SLOT_COPY[mode] || HABIT_SLOT_COPY.ahora;
}

export function getHabitCarouselEmptyCopy(mode) {
  return HABIT_CAROUSEL_EMPTY_COPY[mode] || HABIT_CAROUSEL_EMPTY_COPY.ahora;
}

export function getPeriodicCarouselCopy(mode, { isCadenciaDebt } = {}) {
  if (isCadenciaDebt) return HABIT_PERIODIC_COPY.cadenciaDebt;
  if (mode === 'ahora') return HABIT_PERIODIC_COPY.ahoraFlexible;
  if (mode === 'luego') return HABIT_PERIODIC_COPY.luegoFlexible;
  return '';
}
