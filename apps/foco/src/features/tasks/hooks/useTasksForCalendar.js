import {
  useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore,
} from 'react';
import { addDays, addWeeks, endOfDay, endOfWeek, startOfDay, startOfWeek } from 'date-fns';
import { es } from 'date-fns/locale';
import { CADENCIA_WEEK_STARTS_ON } from '@shared/habits';
import { useSnackbar } from 'notistack';
import { dedupeTasksById, normalizeTaskList } from '@shared/utils/taskListUtils';
import { getTasksForDay } from '@shared/utils/agendaRules';
import { getNormalizedToday } from '@shared/utils/dateUtils';
import { fetchTasksForAgendaRange } from '../api/tasksApi';

const AGENDA_TTL_MS = 30000;
const agendaCache = new Map();
const agendaInFlight = new Map();
const agendaListeners = new Set();
/** Sube con cada cambio local: una respuesta pedida antes ya no vale. */
let agendaEpoch = 0;

function subscribeAgenda(listener) {
  agendaListeners.add(listener);
  return () => agendaListeners.delete(listener);
}

function notifyAgenda() {
  agendaListeners.forEach((listener) => listener());
}

function loadAgendaRange(rangeKey, { from, to, includeCompleted, force = false }) {
  if (!force && agendaInFlight.has(rangeKey)) {
    return agendaInFlight.get(rangeKey);
  }
  const epoch = agendaEpoch;
  const release = () => {
    if (agendaInFlight.get(rangeKey) === promise) agendaInFlight.delete(rangeKey);
  };
  const promise = fetchTasksForAgendaRange({ from, to, includeCompleted })
    .then((docs) => {
      if (epoch !== agendaEpoch) {
        release();
        return loadAgendaRange(rangeKey, { from, to, includeCompleted });
      }
      agendaCache.set(rangeKey, { docs, timestamp: Date.now() });
      notifyAgenda();
      return docs;
    })
    .finally(release);
  agendaInFlight.set(rangeKey, promise);
  return promise;
}

function computeRange(base, viewMode) {
  if (viewMode === 'week') {
    const start = startOfWeek(base, { weekStartsOn: CADENCIA_WEEK_STARTS_ON, locale: es });
    const end = endOfWeek(base, { weekStartsOn: CADENCIA_WEEK_STARTS_ON, locale: es });
    return { start: startOfDay(start), end: endOfDay(end) };
  }
  return { start: startOfDay(base), end: endOfDay(base) };
}

function rangeKeyOf(range, includeCompleted) {
  return `${range.start.getTime()}|${range.end.getTime()}|${includeCompleted}`;
}

function peekAgendaCache(rangeKey) {
  const cached = agendaCache.get(rangeKey);
  if (!cached) return null;
  return {
    ...cached,
    stale: Date.now() - cached.timestamp >= AGENDA_TTL_MS,
  };
}

function prefetchAgendaRange(range, includeCompleted) {
  const key = rangeKeyOf(range, includeCompleted);
  const cached = peekAgendaCache(key);
  if (cached && !cached.stale) return;
  if (agendaInFlight.has(key)) return;
  loadAgendaRange(key, {
    from: range.start,
    to: range.end,
    includeCompleted,
  }).catch(() => {});
}

/** Prefetch del rango visible (hoy / semana) para abrir Agenda sin spinner. */
export function prefetchTasksForCalendar(selectedDate = null, viewMode = 'week', includeCompleted = true) {
  const range = computeRange(selectedDate || getNormalizedToday(), viewMode);
  prefetchAgendaRange(range, includeCompleted);
}

/**
 * Calendario /tareas: caché por rango + SWR.
 * Sync hydrate al montar; la UI no se bloquea con spinner a pantalla completa.
 */
export function useTasksForCalendar(selectedDate, viewMode = 'week') {
  const { enqueueSnackbar } = useSnackbar();
  // La vista agenda siempre trae completadas del rango visible.
  const includeCompleted = true;

  const range = useMemo(
    () => computeRange(selectedDate || getNormalizedToday(), viewMode),
    [selectedDate, viewMode],
  );

  const rangeKey = useMemo(
    () => rangeKeyOf(range, includeCompleted),
    [range, includeCompleted],
  );

  const initialCache = peekAgendaCache(rangeKey);
  const [tasks, setTasks] = useState(() => (
    initialCache ? normalizeTaskList(initialCache.docs) : []
  ));
  const [isFetching, setIsFetching] = useState(!initialCache || Boolean(initialCache?.stale));

  const rangeRef = useRef({ rangeKey, range, includeCompleted });
  rangeRef.current = { rangeKey, range, includeCompleted };

  // Al salir de la Agenda se vence la caché: pudo mover tareas sin actualizarla
  useEffect(() => () => {
    agendaCache.forEach((cached) => { cached.timestamp = 0; });
  }, []);

  const refetch = useCallback(async () => {
    const { rangeKey: key, range: r, includeCompleted: inc } = rangeRef.current;
    setIsFetching(true);
    try {
      agendaEpoch += 1;
      agendaCache.clear();
      const docs = await loadAgendaRange(key, {
        from: r.start,
        to: r.end,
        includeCompleted: inc,
        force: true,
      });
      setTasks(normalizeTaskList(docs));
      return docs;
    } catch (error) {
      console.error('Error al cargar agenda:', error);
      enqueueSnackbar('Error al cargar tareas del calendario', { variant: 'error' });
      throw error;
    } finally {
      setIsFetching(false);
    }
  }, [enqueueSnackbar]);

  useEffect(() => {
    let cancelled = false;
    const cached = peekAgendaCache(rangeKey);

    if (cached) {
      setTasks(normalizeTaskList(cached.docs));
      if (!cached.stale) {
        setIsFetching(false);
        loadAgendaRange(rangeKey, {
          from: range.start,
          to: range.end,
          includeCompleted,
          force: true,
        })
          .then((docs) => {
            if (!cancelled) setTasks(normalizeTaskList(docs));
          })
          .catch(() => {});
        return () => { cancelled = true; };
      }
    }

    setIsFetching(true);
    loadAgendaRange(rangeKey, {
      from: range.start,
      to: range.end,
      includeCompleted,
    })
      .then((docs) => {
        if (!cancelled) setTasks(normalizeTaskList(docs));
      })
      .catch(() => {
        if (!cancelled && !cached) {
          enqueueSnackbar('Error al cargar tareas del calendario', { variant: 'error' });
          setTasks([]);
        }
      })
      .finally(() => {
        if (!cancelled) setIsFetching(false);
      });

    return () => { cancelled = true; };
  }, [rangeKey, enqueueSnackbar, range.start, range.end, includeCompleted]);

  useEffect(() => {
    const base = selectedDate || getNormalizedToday();
    const runPrefetch = () => {
      const step = viewMode === 'week' ? addWeeks : addDays;
      prefetchAgendaRange(computeRange(step(base, 1), viewMode), includeCompleted);
      prefetchAgendaRange(computeRange(step(base, -1), viewMode), includeCompleted);
      const otherMode = viewMode === 'week' ? 'day' : 'week';
      prefetchAgendaRange(computeRange(base, otherMode), includeCompleted);
    };

    const ric = typeof window !== 'undefined' && window.requestIdleCallback;
    const id = ric
      ? window.requestIdleCallback(runPrefetch, { timeout: 1500 })
      : setTimeout(runPrefetch, 400);
    return () => {
      if (ric && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(id);
      } else {
        clearTimeout(id);
      }
    };
  }, [selectedDate, viewMode, includeCompleted]);

  return {
    tasks,
    setTasks,
    /** Compat: la vista Agenda no debe bloquearse. */
    loading: false,
    isFetching,
    range,
    refetch,
    includeCompleted,
  };
}

/** Las tareas y eventos del día, sin duplicados de serie. Se deduplica por día: en toda la semana, el
 * ancla de una serie taparía sus otras instancias. */
function selectDay(docs, day) {
  // Las canceladas van aparte: una no puede ocupar el lugar de otra instancia de su serie
  const { canceladas, ...activas } = getTasksForDay(docs, day);
  const ofDay = new Set(Object.values(activas).flat());
  return {
    ...getTasksForDay(normalizeTaskList(docs.filter((task) => ofDay.has(task))), day),
    canceladas: dedupeTasksById(canceladas),
  };
}

/**
 * Tareas de un día, para pasar de un día a otro sin esperar a la red: se carga la semana
 * entera (más la anterior y la siguiente) y cada día sale de la caché en el mismo render.
 */
export function useTasksForDay(day) {
  const { enqueueSnackbar } = useSnackbar();
  const range = computeRange(day, 'week');
  const rangeKey = rangeKeyOf(range, true);
  const entry = useSyncExternalStore(subscribeAgenda, () => agendaCache.get(rangeKey));
  const docs = entry?.docs;
  const [failedKey, setFailedKey] = useState(null);

  const tareasDelDia = useMemo(() => selectDay(docs || [], day), [docs, day]);

  const dayRef = useRef(day);
  useEffect(() => { dayRef.current = day; }, [day]);

  const prefetchAround = useCallback((base) => {
    prefetchAgendaRange(computeRange(addWeeks(base, -1), 'week'), true);
    prefetchAgendaRange(computeRange(addWeeks(base, 1), 'week'), true);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const week = computeRange(day, 'week');
    const key = rangeKeyOf(week, true);
    const cached = peekAgendaCache(key);
    if (cached) {
      prefetchAgendaRange(week, true);
      prefetchAround(day);
      return undefined;
    }
    setFailedKey(null);
    const loading = loadAgendaRange(key, { from: week.start, to: week.end, includeCompleted: true });
    prefetchAround(day);
    loading
      .catch(() => {
        if (cancelled) return;
        setFailedKey(key);
        enqueueSnackbar('Error al cargar las tareas del día', { variant: 'error' });
      });
    return () => { cancelled = true; };
  }, [day, prefetchAround, enqueueSnackbar]);

  /** Aplica el cambio en todas las semanas en caché: una tarea puede verse en más de una. */
  const setTasks = useCallback((updater) => {
    agendaEpoch += 1;
    agendaCache.forEach((cached, key) => {
      agendaCache.set(key, { ...cached, docs: updater(cached.docs) });
    });
    notifyAgenda();
  }, []);

  /** Lo que hay en caché sigue a la vista, vencido, mientras se vuelve a pedir. */
  const refetch = useCallback(async () => {
    const base = dayRef.current;
    const week = computeRange(base, 'week');
    agendaEpoch += 1;
    agendaCache.forEach((cached) => { cached.timestamp = 0; });
    const fresh = await loadAgendaRange(rangeKeyOf(week, true), {
      from: week.start, to: week.end, includeCompleted: true, force: true,
    });
    prefetchAround(base);
    return fresh;
  }, [prefetchAround]);

  return {
    tareasDelDia,
    setTasks,
    isFetching: !entry && failedKey !== rangeKey,
    refetch,
  };
}
