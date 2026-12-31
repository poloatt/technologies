import { followDeadline, durationToEnd, getQuickDays, moveTaskToDay } from '@foco/features/tasks/utils/taskScheduleMove.js';
import { parseScheduleFromNotes } from '../../../../shared/utils/googleTasksScheduleNotes.js';
import { computeScheduleView } from '@foco/features/tasks/hooks/useTaskSchedule.js';
import { hasUnsavedChanges, mergeExternalChanges } from '../../../../foco/src/features/tasks/form/tareaFormState.js';

const at = (day, h = 0, m = 0) => new Date(2026, 11, day, h, m);

describe('mover una tarea de día', () => {
  test('inicio, fin y límite se mueven juntos y conservan la hora', () => {
    const changes = moveTaskToDay({ fechaInicio: at(28, 14, 2), fechaFin: at(28, 14, 32), fechaVencimiento: at(28, 14, 2) }, at(30));
    expect(changes).toEqual({
      fechaInicio: at(30, 14, 2).toISOString(),
      fechaFin: at(30, 14, 32).toISOString(),
      fechaVencimiento: at(30, 14, 2).toISOString(),
    });
  });

  test('actualiza el horario escrito en las notas, y no toca el resto', () => {
    const descripcion = `Llevar DNI\n\nHorario Attadia:\ninicio: ${at(28, 14).toISOString()}\nfin: ${at(28, 14, 45).toISOString()}`;
    const { descripcion: next } = moveTaskToDay({ descripcion, fechaInicio: at(28, 14) }, at(30));
    expect(next.startsWith('Llevar DNI')).toBe(true);
    expect(parseScheduleFromNotes(next).fechaInicio).toEqual(at(30, 14));
  });

  test('una tarea sin fecha queda en el día elegido', () => {
    expect(new Date(moveTaskToDay({ titulo: 'x' }, at(30)).fechaVencimiento).getDate()).toBe(30);
  });

  test('el límite del mismo día sigue al inicio; uno posterior queda, salvo que quede antes', () => {
    const prevStart = at(28, 14);
    expect(followDeadline({ deadline: at(28, 14), prevStart, nextStart: at(30, 14) })).toEqual(at(30, 14));
    expect(followDeadline({ deadline: at(31, 9), prevStart, nextStart: at(30, 14) })).toEqual(at(31, 9));
    expect(followDeadline({ deadline: at(29, 9), prevStart, nextStart: at(30, 14) })).toEqual(at(30, 14));
    expect(followDeadline({ deadline: at(28, 14), prevStart, nextStart: at(28, 16) })).toEqual(at(28, 16));
    expect(followDeadline({ deadline: null, prevStart, nextStart: at(30) })).toBeNull();
  });

  test('duración: una hora sigue siendo una hora, y puede pasar la medianoche', () => {
    expect(durationToEnd(at(28, 23, 30), at(28, 0, 30))).toBe(60);
    expect(durationToEnd(at(28, 14), at(28, 13))).toBe(5);
    expect(computeScheduleView({ fechaInicio: at(28, 9), fechaFin: at(28, 10) }).scheduleDuration).toBe(60);
  });

  test('un domingo, «Próx. lunes» no repite «Mañana»', () => {
    const [, manana, lunes] = getQuickDays(at(27, 10));
    expect(manana.date).toEqual(at(28));
    expect(lunes.date).toEqual(new Date(2027, 0, 4));
  });
});

describe('editar mientras llegan cambios', () => {
  const base = { titulo: 'A', prioridad: 'BAJA', fechaInicio: at(28) };
  test('una recarga no pisa lo escrito y sí trae lo demás', () => {
    const merged = mergeExternalChanges(base, { ...base, titulo: 'Escribiendo' }, { ...base, titulo: 'B', prioridad: 'ALTA' });
    expect(merged).toMatchObject({ titulo: 'Escribiendo', prioridad: 'ALTA' });
  });
  test('detecta cambios por valor, no por objeto', () => {
    expect(hasUnsavedChanges(base, { ...base, fechaInicio: at(28) })).toBe(false);
    expect(hasUnsavedChanges(base, { ...base, fechaInicio: at(29) })).toBe(true);
  });
});
