/** Días sin registro, días pasados y grilla para marcar rápido. */
import {
  calculateDayLinkedVisibleItems,
  computeRutinaToggleValue,
  groupEntriesIntoDisplayRows,
  groupHabitsByRoutine,
  listDayHabitEntries,
  splitDayHabitEntries,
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
const habitosDelDia = (rutina) => listDayHabitEntries({
  rutina,
  cadenceBuckets: groupRutinaHabitsByCadence({ rutina, habits, habitsPreferences }),
}).map(({ itemId, franjas }) => [itemId, franjas]);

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
  expect(habitosDelDia(rutina)).toEqual(habitosDelDia(ver(-4).rutina));
});

test('la grilla no cambia de orden al marcar', () => {
  const { rutina } = ver(-4);
  const antes = habitosDelDia(rutina);
  expect(antes).toEqual([['dientes', ['MAÑANA', 'NOCHE']], ['crema', ['MAÑANA']], ['gym', []]]);
  const marcada = { ...rutina, bodyCare: { dientes: { MAÑANA: true, NOCHE: false }, crema: { MAÑANA: true } }, ejercicio: { gym: true } };
  expect(habitosDelDia(marcada)).toEqual(antes);
});

test('un hábito sin día fijo se ofrece en el pasado, pero no baja el porcentaje', () => {
  const { rutina } = ver(-4);
  const total = (r) => getRutinaCompletionStats(r, habits, habitsPreferences).total;
  expect(total(rutina)).toBe(3);
  expect(total({ ...rutina, ejercicio: { gym: true } })).toBe(4);
  const { visibleItems } = calculateDayLinkedVisibleItems(rutina, habits, habitsPreferences, { includeOptional: true });
  expect(visibleItems).toHaveLength(4);
});

test('pasado y futuro se agrupan por rutina, sin separar por franja', () => {
  const habitChains = [{ id: 'r1', label: 'Rutina 1', steps: [{ section: 'bodyCare', habitId: 'crema' }, { section: 'bodyCare', habitId: 'dientes' }] }];
  [-4, 2].forEach((offset) => {
    const { rutina } = ver(offset);
    const rows = groupEntriesIntoDisplayRows(listDayHabitEntries({
      rutina,
      cadenceBuckets: groupRutinaHabitsByCadence({ rutina, habits, habitsPreferences, habitChains }),
    }), { orderStacksByChain: true });
    expect(rows[0]).toMatchObject({ kind: 'stack', chainId: 'r1' });
    expect(rows[0].entries.map((e) => [e.itemId, e.franjas])).toEqual([
      ['crema', ['MAÑANA']], ['dientes', ['MAÑANA', 'NOCHE']],
    ]);
    expect(rows.slice(1).every((row) => row.kind === 'single')).toBe(true);
  });
});

test('la lista de hábitos se agrupa por rutina y deja los sueltos en «Sin rutina»', () => {
  const groups = groupHabitsByRoutine(habits, [
    { id: 'r1', label: 'Rutina 1', steps: [{ section: 'ejercicio', habitId: 'gym' }, { section: 'bodyCare', habitId: 'dientes' }] },
  ]);
  expect(groups.map((g) => [g.label, g.items.map((i) => i.habitId)])).toEqual([
    ['Rutina 1', ['gym', 'dientes']],
    ['Sin rutina', ['crema']],
  ]);
});

test('tocar un hábito de varias franjas recorre mañana, noche y vuelta a empezar', () => {
  const franjas = ['MAÑANA', 'NOCHE'];
  const tocar = (valor, horario = franjas) => computeRutinaToggleValue({
    section: 'bodyCare', itemId: 'dientes', rutina: { bodyCare: { dientes: valor } }, habitsPreferences, horario,
  });
  const una = tocar(undefined);
  expect(una).toEqual({ MAÑANA: true, NOCHE: false });
  expect(tocar(una)).toEqual({ MAÑANA: true, NOCHE: true });
  expect(tocar(tocar(una))).toEqual({ MAÑANA: false, NOCHE: false });
  expect(tocar(true)).toEqual({ MAÑANA: false, NOCHE: false });
  expect(tocar(undefined, 'NOCHE')).toEqual({ MAÑANA: false, NOCHE: true });
});

test('un hábito pasa a Hecho cuando tiene todas sus franjas y sale de su rutina', () => {
  const separar = (valor) => {
    const { rutina } = ver(-4);
    const conMarca = { ...rutina, bodyCare: { ...rutina.bodyCare, dientes: valor } };
    const { pending, done } = splitDayHabitEntries({
      rutina: conMarca,
      cadenceBuckets: groupRutinaHabitsByCadence({ rutina: conMarca, habits, habitsPreferences }),
    });
    return [pending.map((e) => e.itemId).includes('dientes'), done.map((e) => e.itemId)];
  };
  expect(separar({ MAÑANA: true, NOCHE: false })).toEqual([true, []]);
  expect(separar({ MAÑANA: true, NOCHE: true })).toEqual([false, ['dientes']]);
});
