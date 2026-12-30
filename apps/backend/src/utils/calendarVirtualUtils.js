import { isMovedOccurrence } from '@attadia/shared/utils/taskListUtils.js';
import { Tareas, TareaSeries } from '../models/index.js';
import { isTaskCompleted } from './agendaListRules.js';
import { appDay, DAY_MS, moveToAppDay } from './googleDay.js';
import {
  buildSerieOccurrenceKey,
  expandSerie,
  findSerieOccurrenceOn,
  inferLooseRrule,
  normalizeTitleForSerieKey,
} from './recurrenceUtils.js';

function dayKey(date) {
  const d = date instanceof Date ? date : new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function taskStartDate(task) {
  const raw = task?.fechaInicio || task?.fechaVencimiento;
  if (!raw) return null;
  const d = raw instanceof Date ? raw : new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

function taskDurationMs(task, start) {
  const endRaw = task?.fechaFin;
  if (!endRaw || !start) return 0;
  const end = endRaw instanceof Date ? endRaw : new Date(endRaw);
  if (Number.isNaN(end.getTime()) || end <= start) return 0;
  const ms = end.getTime() - start.getTime();
  if (ms > 8 * 60 * 60 * 1000) return 0;
  return ms;
}

/** 00:15, mediodía sin duración o una hora con segundos (la de la importación): relleno, no un horario. */
export function isPlaceholderWallClock(date, { hasDuration = false } = {}) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return false;
  if (d.getSeconds() !== 0) return true;
  if (hasDuration && d.getHours() >= 6) return false;
  if (d.getHours() < 6) return true;
  if (!hasDuration && d.getHours() === 12 && d.getMinutes() === 0 && d.getSeconds() === 0) return true;
  if (!hasDuration && d.toISOString().endsWith('T12:00:00.000Z')) return true;
  return false;
}

export function taskUsesPlaceholderClock(task) {
  const start = taskStartDate(task);
  if (!start) return false;
  return isPlaceholderWallClock(start, { hasDuration: taskDurationMs(task, start) > 0 });
}

/** Reloj usable de una serie: prioriza la instancia abierta con hora real. */
export function pickRealWallClock(tasks = []) {
  const ranked = [];
  for (const task of tasks) {
    const start = taskStartDate(task);
    if (!start) continue;
    const durationMs = taskDurationMs(task, start);
    if (isPlaceholderWallClock(start, { hasDuration: durationMs > 0 })) continue;
    const estado = String(task.estado || '').toUpperCase();
    const rank = estado === 'CANCELADA' ? 2 : (isTaskCompleted(task) ? 1 : 0);
    ranked.push({
      hours: start.getHours(),
      minutes: start.getMinutes(),
      durationMs: durationMs || 30 * 60 * 1000,
      rank,
      updated: new Date(task.updatedAt || 0).getTime(),
    });
  }
  ranked.sort((a, b) => (a.rank - b.rank) || (b.updated - a.updated));
  return ranked[0] || null;
}

function isDateOnlySerieAnchor(anchor) {
  if (!anchor || Number.isNaN(anchor.getTime())) return false;
  if (anchor.getMinutes() !== 0 || anchor.getSeconds() !== 0) return false;
  return anchor.getHours() === 12 || anchor.getHours() === 0;
}

/** Aplica la hora de la serie (p. ej. due de Google) a cada ocurrencia del RRULE. */
function occurrenceWithSerieTime(occ, serieDtstart) {
  const occDate = occ instanceof Date ? new Date(occ.getTime()) : new Date(occ);
  if (Number.isNaN(occDate.getTime())) return null;

  const anchor = serieDtstart ? new Date(serieDtstart) : null;
  if (anchor && !Number.isNaN(anchor.getTime())) {
    if (isDateOnlySerieAnchor(anchor)) {
      occDate.setHours(12, 0, 0, 0);
    } else {
      occDate.setHours(
        anchor.getHours(),
        anchor.getMinutes(),
        anchor.getSeconds(),
        anchor.getMilliseconds(),
      );
    }
  } else if (occDate.getHours() === 0 && occDate.getMinutes() === 0) {
    occDate.setHours(12, 0, 0, 0);
  }
  return occDate;
}

/** Alinea la hora de una ocurrencia con dtstart (p. ej. mediodía local en Google Tasks). */
export function applySerieTimeToOccurrence(occ, dtstart) {
  const d = new Date(occ);
  const ref = dtstart instanceof Date ? dtstart : new Date(dtstart);
  if (!Number.isNaN(ref.getTime())) {
    if (isDateOnlySerieAnchor(ref)) {
      d.setHours(12, 0, 0, 0);
    } else {
      d.setHours(ref.getHours(), ref.getMinutes(), ref.getSeconds(), ref.getMilliseconds());
    }
  } else {
    d.setHours(12, 0, 0, 0);
  }
  return d;
}

/** Reloj de pared del ancla Google (fechaInicio timed o noon). */
function resolveAnchorWallClock(anchor) {
  if (!anchor) return null;
  const startRaw = anchor.fechaInicio || anchor.fechaVencimiento;
  if (!startRaw) return null;
  const start = startRaw instanceof Date ? startRaw : new Date(startRaw);
  if (Number.isNaN(start.getTime())) return null;
  const endRaw = anchor.fechaFin || anchor.fechaVencimiento;
  const end = endRaw
    ? (endRaw instanceof Date ? endRaw : new Date(endRaw))
    : null;
  const timed = Boolean(
    anchor.googleTasksSync?.hasTimedSchedule
    || (!isDateOnlySerieAnchor(start) && (start.getHours() !== 12 || start.getMinutes() !== 0)),
  );
  return { start, end: end && !Number.isNaN(end.getTime()) ? end : null, timed };
}

function applyWallClockToOccurrence(occ, serieDtstart, anchorClock) {
  const occDate = occ instanceof Date ? new Date(occ.getTime()) : new Date(occ);
  if (Number.isNaN(occDate.getTime())) return null;

  if (anchorClock?.timed && anchorClock.start) {
    occDate.setHours(
      anchorClock.start.getHours(),
      anchorClock.start.getMinutes(),
      anchorClock.start.getSeconds(),
      anchorClock.start.getMilliseconds(),
    );
    return occDate;
  }

  return occurrenceWithSerieTime(occDate, serieDtstart);
}

function serieIdStr(serieId) {
  if (serieId == null) return '';
  return String(serieId._id ?? serieId);
}

/**
 * Una fila por serie y día: preferir ancla (googleTaskId) frente a instancias materializadas.
 */
export function dedupeSerieInstancesForAgenda(tasks = []) {
  const list = Array.isArray(tasks) ? tasks : [];
  const anchorBySerie = new Map();

  for (const t of list) {
    if (!t.serieId || isMovedOccurrence(t)) continue;
    const sid = serieIdStr(t.serieId);
    if (sid && t.googleTasksSync?.googleTaskId) {
      anchorBySerie.set(sid, t);
    }
  }

  const keptPerSerieDay = new Set();

  return list.filter((t) => {
    if (!t.serieId || isMovedOccurrence(t)) return true;

    const sid = serieIdStr(t.serieId);
    const anchor = anchorBySerie.get(sid);
    if (anchor && String(t._id) === String(anchor._id)) {
      if (!taskUsesPlaceholderClock(anchor)) return true;
      const anchorDay = dayKey(taskStartDate(anchor));
      const betterSameDay = list.some((other) => {
        if (String(other._id) === String(anchor._id)) return false;
        if (serieIdStr(other.serieId) !== sid) return false;
        const otherStart = taskStartDate(other);
        if (!otherStart || dayKey(otherStart) !== anchorDay) return false;
        return !taskUsesPlaceholderClock(other);
      });
      return !betterSameDay;
    }
    if (anchor) {
      const raw = t.fechaVencimiento || t.fechaInicio;
      const anchorRaw = anchor.fechaVencimiento || anchor.fechaInicio;
      if (raw && anchorRaw && dayKey(raw) === dayKey(anchorRaw)) {
        if (taskUsesPlaceholderClock(anchor) && !taskUsesPlaceholderClock(t)) {
          const key = `${sid}|${dayKey(raw)}`;
          if (keptPerSerieDay.has(key)) return false;
          keptPerSerieDay.add(key);
          return true;
        }
        return false;
      }
      const key = `${sid}|${dayKey(raw)}`;
      if (keptPerSerieDay.has(key)) return false;
      keptPerSerieDay.add(key);
      return true;
    }

    const raw = t.fechaVencimiento || t.fechaInicio;
    const key = `${sid}|${dayKey(raw)}`;
    if (keptPerSerieDay.has(key)) return false;
    keptPerSerieDay.add(key);
    return true;
  });
}

/** Misma tarea de Google repetida en BD (sin serieId): una fila por googleTaskId y día. */
export function dedupeAgendaTasksByGoogleDay(tasks = []) {
  const list = Array.isArray(tasks) ? tasks : [];
  const seen = new Set();
  return list.filter((t) => {
    if (t?.virtual) return true;
    const gtid = t?.googleTasksSync?.googleTaskId;
    if (!gtid) return true;
    const raw = t.fechaVencimiento || t.fechaInicio;
    if (!raw) return true;
    const key = `${gtid}|${dayKey(raw)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function isGoogleOriginSerie(serie) {
  return Boolean(serie?.googleSerieKey);
}

/**
 * Anclas Google por serie (fuera del rango visible del calendario).
 */
export async function loadGoogleAnchorsBySerie(userId, serieIds = []) {
  const ids = (Array.isArray(serieIds) ? serieIds : [])
    .map((id) => String(id?._id ?? id))
    .filter(Boolean);
  if (!ids.length || !userId) return new Map();

  const anchors = await Tareas.find({
    usuario: userId,
    serieId: { $in: ids },
    'googleTasksSync.googleTaskId': { $exists: true, $ne: null },
  })
    .select('serieId completada estado fechaInicio fechaFin fechaVencimiento googleTasksSync')
    .lean();

  const map = new Map();
  for (const t of anchors) {
    const sid = serieIdStr(t.serieId);
    if (!sid || map.has(sid)) continue;
    map.set(sid, t);
  }
  return map;
}

/**
 * Turnos que ya tienen su tarea, aunque se haya movido a otro día, cancelado o quede fuera del
 * rango, y los que se borraron: dibujarlos otra vez los duplicaría en su día original.
 */
export async function loadTakenOccurrences(userId, series = []) {
  const ids = series.map(({ _id }) => _id);
  if (!ids.length || !userId) return new Set();
  // Sin `distinct`: la API estricta de MongoDB lo rechaza
  const rows = await Tareas.find({
    usuario: userId,
    serieId: { $in: ids },
    serieOcurrencia: { $type: 'string' },
  }).select('serieOcurrencia').lean();
  return new Set([
    ...rows.map((row) => row.serieOcurrencia),
    ...series.flatMap((s) => (s.turnosBorrados || []).map((day) => `${s._id}|${day}`)),
  ]);
}

const recurrenceTitleKey = (t) => (
  `${t.objetivo?._id || t.objetivo}|${normalizeTitleForSerieKey(t.titulo)}`
);

/**
 * Google no dice qué tareas se repiten: se reconocen por su historial. Abre una fila nueva en cada
 * turno, así que hacen falta al menos tres con el mismo título y un ritmo claro. De cada fila cuenta
 * su primer día, el que puso Google: los demás son a los que se movió.
 * @returns {Promise<Map<string, { rrule: string|null, last: object }>>} regla y última fila de cada
 * título y objetivo, en los objetivos de `items`; de los que no están en `items`, solo lo reciente
 */
async function observeGoogleHistory(userId, items, since = new Date()) {
  if (!items.length) return new Map();
  const keys = new Set(items.map(recurrenceTitleKey));
  const history = new Map();
  (await Tareas.find({
    usuario: userId,
    objetivo: { $in: items.map((t) => t.objetivo?._id || t.objetivo) },
    'googleDueHistory.0': { $exists: true },
  }).select('titulo objetivo estado completada googleDueHistory').lean())
    .forEach((t) => {
      const key = recurrenceTitleKey(t);
      history.set(key, [...(history.get(key) || []), t]);
    });
  return new Map([...history].flatMap(([key, rows]) => {
    const last = rows.reduce((a, b) => (b.googleDueHistory[0] > a.googleDueHistory[0] ? b : a));
    if (!keys.has(key) && last.googleDueHistory[0] < since) return [];
    const rrule = rows.length >= 3 ? inferLooseRrule(rows.map((t) => t.googleDueHistory[0])) : null;
    return [[key, { rrule, last }]];
  }));
}

/** Hasta cuándo mirar atrás por una mensual que ya se completó. */
const CLOSED_LOOKBACK_DAYS = 45;
/** Sin serie no se sabe qué día tocaba: un turno movido estos días sigue siendo el mismo. */
const movedMarginMs = (rrule) => (/MONTHLY/.test(rrule) ? 14 : 3) * DAY_MS;
const isDailyRule = (rrule) => /FREQ=DAILY/i.test(rrule) && Number(rrule.match(/INTERVAL=(\d+)/i)?.[1] || 1) < 7;

/** Regla que muestra el historial de Google para una tarea, o null si no alcanza para saberla. */
export async function inferGoogleRule(userId, task) {
  if (!taskStartDate(task)) return null;
  return (await observeGoogleHistory(userId, [task])).get(recurrenceTitleKey(task))?.rrule || null;
}

/** Con una serie de Google que el usuario no confirmó manda el historial: su regla es una deducción. */
export const followsGoogleHistory = (serie) => (
  serie.googleTasksSync?.exportInstances !== true && !serie.reglaConfirmada
);

/**
 * La repetición de cada tarea, para todas las pantallas: la de su serie activa o, si no tiene, la que
 * muestra su historial de Google. Las que el usuario detuvo no se deducen. `inferred` son series sin
 * guardar, cuyo `_id` es el de la tarea; `cerradas`, las que no tienen un turno abierto.
 */
async function resolveRecurrences(userId, docs, now = new Date()) {
  const ids = [...new Set(docs.map((t) => serieIdStr(t.serieId)).filter(Boolean))];
  const found = await TareaSeries.find({
    usuario: userId,
    $or: [{ _id: { $in: ids } }, { detenida: true }, { reglaConfirmada: true }, { activa: false, 'turnosBorrados.0': { $exists: true } }],
  }).lean();
  const detenidas = new Set(found.filter((s) => s.detenida).map(recurrenceTitleKey));
  const activeIds = new Set(found.filter((s) => s.activa && s.rrule).map((s) => String(s._id)));

  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  yesterday.setHours(0, 0, 0, 0);
  const isCurrent = (t) => !isTaskCompleted(t)
    || new Date(t.completadaEn || t.googleTasksSync.completed || 0) >= yesterday;

  const sinSerie = docs.filter((t) => t.googleTasksSync?.googleTaskId && taskStartDate(t) && isCurrent(t)
    && !activeIds.has(serieIdStr(t.serieId)) && !detenidas.has(recurrenceTitleKey(t)));
  const observed = await observeGoogleHistory(
    userId,
    [...docs.filter((t) => t.objetivo), ...found.filter(followsGoogleHistory)],
    new Date(now.getTime() - CLOSED_LOOKBACK_DAYS * DAY_MS),
  );
  // La que eligió el usuario vale también para la fila nueva que Google abre en cada turno
  const confirmadas = new Map(found.filter((s) => s.reglaConfirmada && s.rrule && !s.detenida)
    .map((s) => [recurrenceTitleKey(s), s.rrule]));
  const ruleOf = (t) => confirmadas.get(recurrenceTitleKey(t)) || observed.get(recurrenceTitleKey(t))?.rrule || null;

  const usable = found.filter((s) => s.rrule && !s.detenida).map((s) => (
    followsGoogleHistory(s) ? { ...s, rrule: ruleOf(s) || s.rrule } : s
  ));
  const series = usable.filter((s) => s.activa && ids.includes(String(s._id)));
  const cerradas = [
    ...usable.filter((s) => !s.activa && s.turnosBorrados?.length)
      .map((s) => ({ serie: s, last: new Date(`${[...s.turnosBorrados].sort().at(-1)}T12:00:00.000Z`) })),
    ...[...observed].flatMap(([key, { last }]) => {
      const regla = ruleOf(last);
      if (!regla || detenidas.has(key) || !isTaskCompleted(last)) return [];
      const [dtstart] = last.googleDueHistory;
      return [{
        serie: { _id: last._id, titulo: last.titulo, objetivo: last.objetivo, rrule: regla, dtstart, inferida: true },
        last: new Date(dtstart.getTime() + movedMarginMs(regla)),
      }];
    }),
  ];
  const byId = new Map(series.map((s) => [String(s._id), s]));

  const inferredByKey = new Map();
  sinSerie.sort((a, b) => taskStartDate(a) - taskStartDate(b)).forEach((t) => {
    const key = recurrenceTitleKey(t);
    const dtstart = new Date(taskStartDate(t));
    dtstart.setHours(12, 0, 0, 0);
    const rrule = ruleOf(t);
    if (rrule) inferredByKey.set(key, { _id: t._id, rrule, dtstart, inferida: true });
  });
  /** La fila de la que se dedujo y las abiertas que le siguen, como el turno que crea Foco al completar. */
  const inferredOf = (t) => {
    const s = inferredByKey.get(recurrenceTitleKey(t));
    if (!s || String(s._id) === String(t._id)) return s;
    const isLater = t.tipo !== 'EVENTO' && !isTaskCompleted(t) && taskStartDate(t) > s.dtstart;
    return isLater ? s : null;
  };
  const withRule = docs.map((t) => {
    const serie = byId.get(serieIdStr(t.serieId));
    if (serie) return { ...t, recurrencia: serie.rrule };
    const inferida = inferredOf(t);
    return inferida
      ? { ...t, recurrencia: inferida.rrule, recurrenciaId: String(inferida._id) }
      : { ...t, recurrencia: null };
  });
  return { series, inferred: [...inferredByKey.values()], cerradas, isCurrent, docs: withRule };
}

/** Añade a cada tarea su regla en `recurrencia` (null si no se repite). */
export async function withRecurrence(userId, docs) {
  return docs.length ? (await resolveRecurrences(userId, docs)).docs : docs;
}

/**
 * Al completar o borrar un turno, la repetición sigue en Google, pero su API no informa el siguiente
 * hasta que está cerca. Se muestran hasta el día que tocaba; si entonces no apareció, es que la
 * recurrente ya no existe.
 */
function turnsAfterClosed(cerradas, docs, rangeTo, now) {
  const abiertas = new Set(docs.filter((t) => !isTaskCompleted(t)).map(recurrenceTitleKey));
  return cerradas.flatMap(({ serie, last }) => {
    const key = recurrenceTitleKey(serie);
    if (isDailyRule(serie.rrule) || abiertas.has(key)) return [];
    const turns = expandSerie(serie.rrule, new Date(serie.dtstart), last, new Date(rangeTo))
      .map(appDay)
      .filter((day) => day > appDay(last));
    if (!turns.length || turns[0] <= appDay(now)) return [];
    abiertas.add(key);
    const objetivo = docs.find((t) => String(t.objetivo?._id || t.objetivo) === String(serie.objetivo))?.objetivo;
    return turns.map((day) => {
      const fecha = new Date(`${day}T12:00:00.000Z`);
      return plannedTurn(serie, day, {
        titulo: serie.titulo,
        objetivo: objetivo || serie.objetivo,
        fechaInicio: fecha,
        fechaVencimiento: fecha,
      });
    });
  });
}

/** Turno que solo se muestra: todavía no es una tarea. */
function plannedTurn(serie, day, fields) {
  const id = `previsto:${serie._id}:${day}`;
  return {
    _id: id,
    id,
    ...(serie.inferida ? { recurrenciaId: String(serie._id) } : { serieId: serie._id }),
    tipo: 'TAREA',
    estado: 'PENDIENTE',
    completada: false,
    virtual: true,
    previsto: true,
    recurrencia: serie.rrule,
    ...fields,
  };
}

/**
 * Google solo tiene el turno actual de una recurrente. Suma a la lista los que le siguen, para verlos
 * venir: no se guardan ni se envían. No en las de cada pocos días, que llenarían la lista.
 */
export async function loadPlannedTurns(userId, docs, rangeTo, now = new Date()) {
  const { series, inferred, cerradas, isCurrent, docs: withRule } = await resolveRecurrences(userId, docs, now);
  const taken = await loadTakenOccurrences(userId, series);
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);

  const planned = [...series, ...inferred].flatMap((serie) => {
    if (serie.googleTasksSync?.exportInstances === true || isDailyRule(serie.rrule)) return [];
    const turnos = withRule.filter((t) => (
      serie.inferida ? t.recurrenciaId === String(serie._id) : serieIdStr(t.serieId) === String(serie._id)
    ));
    // El siguiente puede estar solo en Foco, que lo crea al completar, hasta que Google lo muestre
    const actual = turnos
      .filter((t) => taskStartDate(t) && (t.googleTasksSync?.googleTaskId
        ? isCurrent(t)
        : !isTaskCompleted(t) && taskStartDate(t) > endOfToday))
      .sort((a, b) => taskStartDate(b) - taskStartDate(a))[0];
    if (!actual) return [];

    const start = taskStartDate(actual);
    // Si se movió, su clave guarda el día que le tocaba
    const original = String(actual.serieOcurrencia || '').split('|')[1];
    const turn = findSerieOccurrenceOn(serie, original ? new Date(`${original}T12:00:00`) : start) || start;
    const after = new Date(Math.max(turn, start, endOfToday));
    // Sin serie no se sabe qué día le tocaba: si se adelantó, ese mismo turno no es el que sigue
    if (serie.inferida) {
      const last = Math.max(...turnos.map(taskStartDate));
      after.setTime(Math.max(after.getTime(), last + movedMarginMs(serie.rrule)));
    }
    const days = new Set(turnos.map(taskStartDate).filter(Boolean).map(appDay));
    const next = expandSerie(serie.rrule, new Date(serie.dtstart), after, new Date(rangeTo)).filter((occ) => (
      appDay(occ) > appDay(after) && !days.has(appDay(occ)) && !taken.has(buildSerieOccurrenceKey(serie._id, occ))
    ));
    // Mismo horario que el actual, corrido los días que hay entre los dos
    return next.map((occ) => {
      const day = appDay(occ);
      const shift = moveToAppDay(start, day) - start;
      const move = (value) => (value ? new Date(new Date(value).getTime() + shift) : value);
      return plannedTurn(serie, day, {
        titulo: actual.titulo,
        objetivo: actual.objetivo,
        fechaInicio: move(actual.fechaInicio),
        fechaFin: move(actual.fechaFin),
        fechaVencimiento: move(actual.fechaVencimiento),
      });
    });
  });

  return [
    ...withRule,
    ...planned,
    ...turnsAfterClosed(cerradas, [...docs, ...planned], rangeTo, now),
  ];
}

/**
 * Ocurrencias virtuales (no persistidas) para el calendario — modelo tipo Google Tasks.
 */
export function buildVirtualTasksForRange(
  series = [],
  rangeFrom,
  rangeTo,
  existingTasks = [],
  externalAnchorsBySerie = new Map(),
  takenOccurrences = new Set(),
) {
  const from = new Date(rangeFrom);
  const to = new Date(rangeTo);
  from.setHours(0, 0, 0, 0);
  to.setHours(23, 59, 59, 999);

  const occupied = new Set();
  const anchorBySerie = new Map();

  for (const t of existingTasks) {
    const sid = serieIdStr(t.serieId);
    if (!sid) continue;
    const d = t.fechaVencimiento || t.fechaInicio;
    if (d && !isMovedOccurrence(t)) occupied.add(`${sid}|${dayKey(d)}`);
    if (t.googleTasksSync?.googleTaskId) {
      anchorBySerie.set(sid, t);
    }
  }

  if (externalAnchorsBySerie instanceof Map) {
    for (const [sid, anchor] of externalAnchorsBySerie) {
      if (!anchorBySerie.has(sid)) anchorBySerie.set(sid, anchor);
    }
  }

  const virtual = [];

  for (const serie of series) {
    if (!serie?.activa || !serie.rrule) continue;

    const sid = String(serie._id);
    const anchor = anchorBySerie.get(sid);
    const googleSerie = isGoogleOriginSerie(serie);

    if (googleSerie && !anchor) continue;
    if (anchor && isTaskCompleted(anchor)) continue;

    // Google Tasks solo tiene la instancia actual. Expandir el RRULE en el rango
    // reinyecta tareas de hace años (GSUITE, B corp, recibos 2019) en la semana visible.
    const exportInstances = serie.googleTasksSync?.exportInstances === true;
    if (googleSerie && !exportInstances) continue;

    const dtstart = new Date(serie.dtstart);
    if (Number.isNaN(dtstart.getTime())) continue;

    let occurrences;
    try {
      occurrences = expandSerie(serie.rrule, dtstart, from, to);
    } catch {
      continue;
    }

    const anchorClock = resolveAnchorWallClock(anchor);

    for (const occ of occurrences) {
      if (takenOccurrences.has(buildSerieOccurrenceKey(sid, occ))) continue;
      const occAt = applyWallClockToOccurrence(occ, dtstart, anchorClock);
      if (!occAt) continue;

      const dk = dayKey(occAt);
      const key = `${sid}|${dk}`;
      if (occupied.has(key)) continue;
      occupied.add(key);

      virtual.push({
        _id: `virtual:${serie._id}:${dk}`,
        titulo: serie.titulo,
        descripcion: serie.descripcion || '',
        usuario: serie.usuario,
        objetivo: serie.objetivo,
        serieId: serie._id,
        fechaInicio: occAt,
        fechaVencimiento: occAt,
        fechaFin: anchorClock?.end
          ? new Date(
            occAt.getTime() + (anchorClock.end.getTime() - anchorClock.start.getTime()),
          )
          : undefined,
        tipo: 'TAREA',
        estado: 'PENDIENTE',
        completada: false,
        virtual: true,
        esRecurrente: true,
        googleTasksSync: {
          enabled: false,
          googleTaskListId: serie.googleTasksSync?.googleTaskListId || null,
          hasTimedSchedule: Boolean(anchorClock?.timed),
        },
      });
    }
  }

  return virtual;
}

export async function loadSeriesForAgenda(userId, { from, to } = {}) {
  const query = {
    usuario: userId,
    activa: true,
    rrule: { $exists: true, $ne: '' },
  };

  // Descartar series que no pueden tener ocurrencias en el rango visible:
  // - dtstart posterior al fin del rango
  // - serie finalizada (hasta) antes del inicio del rango
  if (to) {
    query.dtstart = { $lte: new Date(to) };
  }
  if (from) {
    query.$or = [
      { hasta: { $exists: false } },
      { hasta: null },
      { hasta: { $gte: new Date(from) } },
    ];
  }

  return TareaSeries.find(query)
    .populate('objetivo', 'nombre estado')
    .lean();
}
