import { Tareas } from '../models/index.js';
import * as agendaListRules from './agendaListRules.js';
import { isGoogleCalendarImportedEvent } from './googleCalendarEventMapper.js';
import {
  buildVirtualTasksForRange,
  dedupeAgendaTasksByGoogleDay,
  dedupeSerieInstancesForAgenda,
  loadGoogleAnchorsBySerie,
  loadPlannedTurns,
  loadSeriesForAgenda,
  loadTakenOccurrences,
} from './calendarVirtualUtils.js';

const LIST_VIRTUAL_LOOKBACK_DAYS = parseInt(
  process.env.GTASKS_LIST_VIRTUAL_LOOKBACK_DAYS || '7',
  10,
);
const LIST_VIRTUAL_HORIZON_DAYS = parseInt(
  process.env.GTASKS_LIST_VIRTUAL_HORIZON_DAYS || '90',
  10,
);
const RECENT_COMPLETION_DAYS = 14;
const MAINTENANCE_COOLDOWN_MS = 60_000;
const maintenanceInFlight = new Set();
const maintenanceLastRun = new Map();

/** No bloquea la lectura de agenda/lista. Como mucho una pasada por usuario por minuto. */
function scheduleRecurringAgendaMaintenance(userId) {
  const key = String(userId || '');
  if (!key || maintenanceInFlight.has(key)) return;
  const last = maintenanceLastRun.get(key) || 0;
  if (Date.now() - last < MAINTENANCE_COOLDOWN_MS) return;
  maintenanceInFlight.add(key);
  maintenanceLastRun.set(key, Date.now());
  (async () => {
    try {
      const { ensureOpenRecurringPeriods, realignPlaceholderRecurringClocks } = await import(
        '../services/googleTasksRecurrenceService.js'
      );
      await ensureOpenRecurringPeriods(userId);
      await realignPlaceholderRecurringClocks(userId);
    } catch (err) {
      console.warn('ensureOpenRecurringPeriods:', err?.message || err);
    } finally {
      maintenanceInFlight.delete(key);
    }
  })();
}

function isRecentRecurringCompletion(task, now = new Date()) {
  if (!task?.serieId || !agendaListRules.isTaskCompleted(task)) return false;
  const raw = task.fechaVencimiento || task.fechaInicio;
  if (!raw) return false;
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return false;
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - RECENT_COMPLETION_DAYS);
  return dt.getTime() >= start.getTime();
}

function buildUserAccessClause(userId) {
  return {
    $or: [
      { usuario: userId },
      { owners: userId },
    ],
  };
}

function buildOverlapQuery(userId, from, to, extraClauses = [], { completedInRange = false, includeBacklog = false } = {}) {
  return {
    $and: [
      buildUserAccessClause(userId),
      {
        $or: [
          { fechaVencimiento: { $gte: from, $lte: to } },
          { fechaInicio: { $gte: from, $lte: to } },
          {
            tipo: 'EVENTO',
            fechaInicio: { $lte: to },
            fechaFin: { $gte: from },
          },
          // Completadas o canceladas ese día aunque vencieran otro
          ...(completedInRange ? [
            { completadaEn: { $gte: from, $lte: to } },
            { canceladaEn: { $gte: from, $lte: to } },
            { 'googleTasksSync.completed': { $gte: from, $lte: to } },
          ] : []),
          // Backlog: pendientes sin ninguna fecha
          ...(includeBacklog ? [{
            tipo: { $ne: 'EVENTO' },
            fechaInicio: null,
            fechaVencimiento: null,
            completada: { $ne: true },
            estado: { $nin: ['COMPLETADA', 'CANCELADA'] },
          }] : []),
        ],
      },
      ...extraClauses,
    ],
  };
}

/**
 * Tareas para calendario: anclas reales + ocurrencias virtuales (sin materializar en BD).
 */
export async function getTareasForAgendaRange(userId, rangeFrom, rangeTo, options = {}) {
  const from = new Date(rangeFrom);
  const to = new Date(rangeTo);
  from.setHours(0, 0, 0, 0);
  to.setHours(23, 59, 59, 999);

  const extraClauses = [];
  if (options.excludeCancelled) {
    extraClauses.push({ estado: { $ne: 'CANCELADA' } });
    extraClauses.push({ 'googleTasksSync.syncStatus': { $ne: 'unlinked' } });
  }
  if (options.excludeCompletedNonRecurring) {
    extraClauses.push({
      $or: [
        { estado: { $ne: 'COMPLETADA' } },
        { serieId: { $ne: null } },
      ],
    });
  }

  // Series + sus anclas Google corren en paralelo con la consulta principal de tareas reales.
  // El frontend solo usa el id de serieId (no rrule/activa/dtstart), por eso no
  // se popula serieId. Se excluyen campos pesados no usados por el calendario
  // (subtareas SÍ se conservan: el form de edición las necesita).
  const seriesWithAnchorsPromise = loadSeriesForAgenda(userId, { from, to }).then(async (series) => {
    const [anchorsBySerie, taken] = await Promise.all([
      loadGoogleAnchorsBySerie(userId, series.map((s) => s._id)),
      loadTakenOccurrences(userId, series),
    ]);
    return { series, anchorsBySerie, taken };
  });

  const [{ series, anchorsBySerie, taken }, realDocs] = await Promise.all([
    seriesWithAnchorsPromise,
    Tareas.find(buildOverlapQuery(userId, from, to, extraClauses, options))
      .select('-googleDueHistory -archivos -googleTasksSync.syncErrors')
      .populate('objetivo', 'nombre estado')
      .populate('owners', 'nombre email')
      .sort({ fechaInicio: 1 })
      .lean({ virtuals: true }),
  ]);

  const deduped = dedupeAgendaTasksByGoogleDay(dedupeSerieInstancesForAgenda(realDocs));
  const virtual = buildVirtualTasksForRange(series, from, to, deduped, anchorsBySerie, taken);
  const seenIds = new Set();
  const merged = [];
  for (const doc of [...deduped, ...virtual]) {
    const id = String(doc._id);
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    merged.push(doc);
  }

  scheduleRecurringAgendaMaintenance(userId);
  return merged.map(transformAgendaDoc);
}

/**
 * Añade ocurrencias virtuales de series activas a la lista de tareas (/tareas).
 */
export async function appendVirtualRecurrenceTasks(userId, realDocs = []) {
  const list = Array.isArray(realDocs) ? realDocs : [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const from = new Date(today);
  from.setDate(from.getDate() - LIST_VIRTUAL_LOOKBACK_DAYS);
  const to = new Date(today);
  to.setDate(to.getDate() + LIST_VIRTUAL_HORIZON_DAYS);
  to.setHours(23, 59, 59, 999);

  const series = await loadSeriesForAgenda(userId, { from, to });
  const deduped = dedupeSerieInstancesForAgenda(list);
  const anchorsBySerie = await loadGoogleAnchorsBySerie(
    userId,
    series.map((s) => s._id),
  );
  const taken = await loadTakenOccurrences(userId, series);
  const virtual = buildVirtualTasksForRange(series, from, to, deduped, anchorsBySerie, taken);

  const seenIds = new Set(list.map((d) => String(d._id)));
  const merged = [...list];
  for (const v of virtual) {
    const id = String(v._id);
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    merged.push(v);
  }
  return merged;
}

export function getDefaultListRange() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const from = new Date(today);
  from.setDate(from.getDate() - LIST_VIRTUAL_LOOKBACK_DAYS);
  const to = new Date(today);
  to.setDate(to.getDate() + LIST_VIRTUAL_HORIZON_DAYS);
  to.setHours(23, 59, 59, 999);
  return { from, to };
}

function transformAgendaDoc(doc) {
  const objetivoRef = doc.objetivo?._id ?? doc.objetivo;
  const objetivo =
    objetivoRef != null
      ? {
          ...(typeof doc.objetivo === 'object' && doc.objetivo !== null ? doc.objetivo : {}),
          id: String(objetivoRef),
        }
      : null;

  return {
    ...doc,
    id: String(doc._id),
    esRecurrente: Boolean(doc.esRecurrente || doc.virtual),
    objetivo,
    isGoogleTasksEnabled: doc.googleTasksSync?.enabled || false,
    googleTasksSyncStatus: doc.googleTasksSync?.syncStatus || null,
  };
}

/**
 * Filtra documentos de lista por vista Ahora/Luego (testeable sin BD).
 */
export function filterDocsForListView(docs, options = {}, now = new Date()) {
  const { isInAhora, isInLuego, isTaskCompleted, isTaskCancelled } = agendaListRules;
  const includeCompleted = options.includeCompleted === true;
  const view = options.view;

  return docs.filter((t) => {
    // Canceladas: en Archivo y, con `includeCancelled`, en su día. Nunca en Ahora/Luego.
    if (isTaskCancelled(t) && options.includeCancelled !== true) return false;
    // Desvinculadas de Google (eliminadas allí) no deben aparecer en activas.
    if (t.googleTasksSync?.syncStatus === 'unlinked') return false;
    if (!includeCompleted && isTaskCompleted(t)) {
      if (!isRecentRecurringCompletion(t, now)) return false;
    }
    if (view === 'ahora') return isInAhora(t, now);
    if (view === 'luego') return isInLuego(t, now);
    return true;
  });
}

/**
 * Lista agenda (/tareas): rango acotado + virtuales, sin paginar todo el universo.
 * Los eventos de Google Calendar van solo con `includeCalendarEvents`, y las tareas sin fecha
 * con `includeBacklog`. Con `includePlanned`, las de una serie llevan su regla en `recurrencia` y
 * se suma el turno que sigue (`previsto`), que todavía no es una tarea.
 */
export async function getTareasForListRange(userId, rangeFrom, rangeTo, options = {}) {
  const docs = await getTareasForAgendaRange(userId, rangeFrom, rangeTo, {
    excludeCancelled: true,
    excludeCompletedNonRecurring: options.includeCompleted !== true,
    includeBacklog: options.includeBacklog === true,
  });
  const visibles = options.includeCalendarEvents === true
    ? docs
    : docs.filter((d) => !isGoogleCalendarImportedEvent(d));
  const lista = filterDocsForListView(visibles, options);
  return options.includePlanned === true ? loadPlannedTurns(userId, lista, rangeTo) : lista;
}

export { buildOverlapQuery };
