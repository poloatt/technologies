/** Días sin registro, días pasados y grilla para marcar rápido. */
import {
  calculateDayLinkedVisibleItems,
  groupHistoricalDayEntriesByFranja,
  groupRutinaHabitsByCadence,
  isRutinaDraftId,
  resolveEffectiveRutinaView,
  resolveRutinaForDate,
  getRutinaCompletionStats,
} from '@shared/habits';
import { formatDateForAPI, getNormalizedToday, parseAPIDate } from '../../../../shared/utils/dateUtils.js';

const dia = (offset) => {
  const d = getNormalizedToday();
  d.setDate(d.getDate() + offset);
  return formatDateForAPI(d);
};
const diario = (horarios) => ({ activo: true, tipo: 'DIARIO', periodo: 'CADA_DIA', frecuencia: 1, horarios });
const habits = {
  bodyCare: [
    { id: 'dientes', label: 'Dientes', activo: true, orden: 0 },
    { id: 'crema', label: 'Crema', activo: true, orden: 1 },
  ],
  ejercicio: [{ id: 'gym', label: 'Gym', activo: true, orden: 0 }],
};
const habitsPreferences = {
  bodyCare: { dientes: diario(['MAÑANA', 'NOCHE']), crema: diario(['MAÑANA']) },
  ejercicio: { gym: { activo: true, tipo: 'MENSUAL', periodo: 'CADA_MES', frecuencia: 2, horarios: [], diasSemana: [], diasMes: [] } },
};
const ver = (offset, rutina = null, rutinas = []) => resolveEffectiveRutinaView({
  rutina, viewDate: parseAPIDate(dia(offset)), habits, habitsPreferences, rutinas,
});
const grupos = (rutina) => groupHistoricalDayEntriesByFranja({
  rutina,
  cadenceBuckets: groupRutinaHabitsByCadence({ rutina, habits, habitsPreferences }),
}).map(({ key, entries }) => [key, entries.map((e) => e.itemId)]);

test('hoy sin registro no toma prestada la rutina de otro día', () => {
  const ayer = { _id: 'a', fecha: dia(-1) };
  expect(resolveRutinaForDate({ rutina: ayer, rutinas: [ayer], targetDate: getNormalizedToday() })).toBeNull();
});

test('un día pasado sin registro se puede marcar; uno futuro no', () => {
  const pasado = ver(-4);
  expect(isRutinaDraftId(pasado.rutina._id)).toBe(true);
  expect(pasado).toMatchObject({ dayMode: 'historical', readOnly: false, isPreview: false });
  expect(ver(2)).toMatchObject({ dayMode: 'future', readOnly: true, isPreview: true });
});

test('la primera marca de un borrador no oculta los demás hábitos', () => {
  const enCurso = { _id: `draft:${dia(-4)}`, fecha: dia(-4), config: {}, bodyCare: { crema: { MAÑANA: true } } };
  const { rutina } = ver(-4, enCurso, [enCurso]);
  expect(rutina.bodyCare.crema).toEqual({ MAÑANA: true });
  expect(grupos(rutina)).toEqual(grupos(ver(-4).rutina));
});

test('la grilla no cambia de orden al marcar', () => {
  const { rutina } = ver(-4);
  const antes = grupos(rutina);
  expect(antes).toEqual([['MAÑANA', ['dientes', 'crema']], ['NOCHE', ['dientes']], ['GENERAL', ['gym']]]);
  const marcada = { ...rutina, bodyCare: { dientes: { MAÑANA: true, NOCHE: false }, crema: { MAÑANA: true } }, ejercicio: { gym: true } };
  expect(grupos(marcada)).toEqual(antes);
});

test('un hábito sin día fijo se ofrece en el pasado, pero no baja el porcentaje', () => {
  const { rutina } = ver(-4);
  const total = (r) => getRutinaCompletionStats(r, habits, habitsPreferences).total;
  expect(total(rutina)).toBe(3);
  expect(total({ ...rutina, ejercicio: { gym: true } })).toBe(4);
  const { visibleItems } = calculateDayLinkedVisibleItems(rutina, habits, habitsPreferences, { includeOptional: true });
  expect(visibleItems).toHaveLength(4);
});
