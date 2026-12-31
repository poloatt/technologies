/** Adelantar un hábito: se hace hoy y salda el turno de otro día. */
import {
  buildAdvancedTurns,
  getAdvancedDoneDay,
  getCompletionTurnDay,
  getDoneTodayMessage,
  getPeriodicCarouselMode,
  isHabitAdvanceable,
  isHabitCompletedForHistorial,
  resolveDayLinkedQuota,
  resolveDoneTodayTurn,
} from '@shared/habits';
import { parseAPIDate } from '../../../../shared/utils/dateUtils.js';
import { collectRutinaUpdateSectionKeys, buildRutinaUpdatePatches } from '../rutinaUpdatePatches.js';
import { buildRutinaUpdateSetOps } from '../rutinaCompletitudUtils.js';

// Jueves 31/12/2026; la semana va de lunes a domingo
const HOY = '2026-12-31';
const cadencia = (extra) => ({ activo: true, frecuencia: 1, horarios: [], diasSemana: [], diasMes: [], ...extra });
const lunes = cadencia({ tipo: 'SEMANAL', diasSemana: [1] });
const LMV = cadencia({ tipo: 'SEMANAL', frecuencia: 3, diasSemana: [1, 3, 5] });
const semanal = cadencia({ tipo: 'SEMANAL' });
const dia5 = cadencia({ tipo: 'MENSUAL', diasMes: [5] });
const cada4 = cadencia({ tipo: 'PERSONALIZADO', periodo: 'CADA_DIA', frecuencia: 4 });

/** Registros con el historial derivado, como los arma RutinasContext. */
function registros(marcas) {
  const lista = Object.entries(marcas).map(([fecha, turno]) => ({
    _id: fecha, fecha, s: { x: turno !== false }, habitAdvances: { s: { x: typeof turno === 'string' ? turno : null } },
  }));
  const historial = { s: { x: {} } };
  lista.forEach((r) => {
    if (isHabitCompletedForHistorial(r.s.x)) historial.s.x[getCompletionTurnDay(r, 's', 'x', r.fecha)] = true;
  });
  const advancedTurns = buildAdvancedTurns(lista);
  return lista.map((r) => ({ ...r, historial, advancedTurns }));
}

const enDia = (rutinas, fecha) => ({
  fecha, s: { x: false }, historial: rutinas[0]?.historial, advancedTurns: rutinas[0]?.advancedTurns,
});
const pendiente = (config, rutinas, fecha, { hoy = HOY } = {}) => {
  const dayMode = fecha === hoy ? 'today' : (fecha > hoy ? 'future' : 'historical');
  const rutina = enDia(rutinas, fecha);
  return resolveDayLinkedQuota({
    fechaObjetivo: parseAPIDate(fecha),
    config,
    historialCompletado: Object.keys(rutina.historial?.s?.x || {}).map((d) => parseAPIDate(d)),
    rutinaForPlan: rutina,
    section: 's',
    itemId: 'x',
    dayMode,
    anchorDate: parseAPIDate(hoy),
  }).visible;
};
const turno = (config, rutinas, viewDay) => resolveDoneTodayTurn({
  config, section: 's', itemId: 'x', viewDay, today: HOY, rutinas,
});

test('la farmacia del lunes que viene, hecha hoy, no se vuelve a pedir', () => {
  const antes = registros({ '2026-12-28': true });
  expect(pendiente(lunes, antes, '2027-01-04')).toBe(true);
  expect(turno(lunes, antes, '2027-01-04')).toBe('2027-01-04');

  const despues = registros({ '2026-12-28': true, [HOY]: '2027-01-04' });
  ['2027-01-04', '2027-01-05', '2027-01-10'].forEach((d) => expect(pendiente(lunes, despues, d)).toBe(false));
  expect(pendiente(lunes, despues, '2027-01-11')).toBe(true);
  // Al llegar ese lunes, y al mirarlo después, tampoco aparece pendiente
  expect(pendiente(lunes, despues, '2027-01-04', { hoy: '2027-01-04' })).toBe(false);
  expect(pendiente(lunes, despues, '2027-01-04', { hoy: '2027-01-08' })).toBe(false);
});

test('sin adelanto, la misma marca de hoy no salda el turno siguiente', () => {
  const rutinas = registros({ '2026-12-28': true, [HOY]: true });
  expect(pendiente(lunes, rutinas, '2027-01-04')).toBe(true);
});

test('desde el arrastre de un turno se cubre el turno, no el arrastre', () => {
  expect(turno(lunes, registros({ '2026-12-28': true }), '2027-01-06')).toBe('2027-01-04');
});

test('lo que se debe hoy va primero', () => {
  expect(turno(lunes, registros({ '2026-12-28': false }), '2027-01-04')).toBeNull();
  expect(turno(semanal, registros({ '2026-12-28': false }), '2027-01-06')).toBeNull();
});

test('mensual con día fijo', () => {
  const antes = registros({ '2026-12-05': true });
  expect(turno(dia5, antes, '2027-01-05')).toBe('2027-01-05');
  const despues = registros({ '2026-12-05': true, [HOY]: '2027-01-05' });
  expect(pendiente(dia5, despues, '2027-01-05')).toBe(false);
  expect(pendiente(dia5, despues, '2027-02-05')).toBe(true);
});

test('semanal sin día fijo: cubre toda la semana elegida y ninguna otra', () => {
  const antes = registros({ '2026-12-28': true });
  expect(turno(semanal, antes, '2027-01-10')).toBe('2027-01-10');
  const despues = registros({ '2026-12-28': true, [HOY]: '2027-01-10' });
  ['2027-01-04', '2027-01-07', '2027-01-10'].forEach((d) => expect(pendiente(semanal, despues, d)).toBe(false));
  expect(pendiente(semanal, despues, '2027-01-17')).toBe(true);
});

test('con varios turnos por semana solo se salda el elegido', () => {
  const despues = registros({ '2026-12-28': true, '2026-12-30': true, [HOY]: '2027-01-06' });
  expect(pendiente(LMV, despues, '2027-01-01')).toBe(true);
  expect(pendiente(LMV, despues, '2027-01-04')).toBe(true);
  expect(pendiente(LMV, despues, '2027-01-06')).toBe(false);
  expect(pendiente(LMV, despues, '2027-01-08')).toBe(true);
  expect(getPeriodicCarouselMode(LMV, enDia(despues, '2027-01-06'), 's', 'x', 'MAÑANA')).toBeNull();
});

test('«cada N días» no guarda turno: vuelve a contar desde hoy', () => {
  const antes = registros({ '2026-12-30': true });
  expect(turno(cada4, antes, '2027-01-03')).toBeNull();
  const despues = registros({ '2026-12-30': true, [HOY]: true });
  expect(pendiente(cada4, despues, '2027-01-03')).toBe(false);
  expect(pendiente(cada4, despues, '2027-01-04')).toBe(true);
});

test('desde un día pasado la marca cuenta para hoy', () => {
  expect(turno(lunes, registros({ '2026-12-21': true }), '2026-12-28')).toBeNull();
});

test('los diarios no se adelantan', () => {
  expect(isHabitAdvanceable(cadencia({ tipo: 'DIARIO' }))).toBe(false);
  expect(isHabitAdvanceable({ ...cada4, frecuencia: 1 })).toBe(false);
  [lunes, semanal, dia5, cada4].forEach((c) => expect(isHabitAdvanceable(c)).toBe(true));
});

test('desmarcar hoy libera el turno aunque quede guardado', () => {
  const [hoy] = registros({ [HOY]: '2027-01-04' });
  expect(getAdvancedDoneDay({ ...hoy, fecha: '2027-01-07' }, 's', 'x', lunes)).toBe(HOY);
  expect(buildAdvancedTurns([{ ...hoy, s: { x: false } }])).toEqual({});
});

test('el aviso dice qué turno cubre', () => {
  const aviso = (config, turn, fromFuture = true) => getDoneTodayMessage({ label: 'Farmacia', config, turn, fromFuture });
  expect(aviso(lunes, '2027-01-04')).toBe('Farmacia: hecho hoy. Cubre el lunes 4 de enero.');
  expect(aviso(semanal, '2027-01-10')).toBe('Farmacia: hecho hoy. Cubre la cuota de esa semana.');
  expect(aviso(lunes, null)).toBe('Farmacia: hecho hoy. Cubre lo pendiente de esta semana.');
  expect(aviso(lunes, null, false)).toBe('Farmacia: hecho hoy');
});

test('el servidor guarda el turno por ítem y no lo toma como una sección de hábitos', () => {
  const guardar = (habitAdvances) => {
    const body = { bodyCare: { x: true }, habitAdvances };
    const actual = { bodyCare: { x: false }, config: {} };
    const secciones = collectRutinaUpdateSectionKeys(actual, body);
    expect(secciones.has('habitAdvances')).toBe(false);
    return buildRutinaUpdateSetOps(buildRutinaUpdatePatches(actual, body, secciones), body, actual);
  };
  expect(guardar({ bodyCare: { x: '2027-01-04' } })).toMatchObject({ 'bodyCare.x': true, 'habitAdvances.bodyCare.x': '2027-01-04' });
  expect(guardar({ bodyCare: { x: null } })['habitAdvances.bodyCare.x']).toBeNull();
  expect(guardar({ bodyCare: { x: 'lunes' } })).not.toHaveProperty(['habitAdvances.bodyCare.x']);
});
