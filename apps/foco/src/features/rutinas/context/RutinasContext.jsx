import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { useSnackbar } from 'notistack';
import clienteAxios from '@shared/config/axios.js';
import { startOfDay } from 'date-fns';
import { getNormalizedToday, toISODateString, parseAPIDate, formatDateForAPI } from '@shared/utils/dateUtils.js';
import { resolveHabitConfigApplyFrom, getRutinaDayMode, buildDraftRutinaForDate, getRutinaDayKey, isRutinaDraftId, buildHabitDeferralUpdate, buildAdvancedTurns, getCompletionTurnDay, getRutinaDraftId, HABIT_DEFERRAL_ACTION, buildDeferralPayload } from '@shared/habits';
import rutinasService from '../api/rutinasService.js';
import { UISettingsContext } from '@shared/context/UISettingsContext.jsx';
import { isHabitCompletedForHistorial, ensureHabitCompletionShape, rutinaItemValuesDiffer } from '@shared/habits/domain/habitCompletionUtils.js';
import { normalizeTimeOfDay } from '@shared/utils/timeOfDayUtils.js';
import { getCachedHabitsPreferences, invalidateHabitsPreferencesCache } from '../../habits/hooks/useHabitsPreferences.js';
import { resolveUndoScope } from '@shared/config/undoScopeConfig.js';
import { useScopedActionHistory } from '@shared/hooks/useScopedUndo.js';
import { ACTION_TYPES } from '@shared/context/ActionHistoryContext.jsx';
import {
  recordRutinaSectionAction,
  recordRutinaConfigAction,
  recordRutinaCrudAction,
  recordRutinaSectionDiff,
} from '@shared/undo/undoRecordingUtils.js';

const SCOPES_WITH_RUTINA_UNDO = new Set(['tareas', 'rutinas']);

import { HABIT_SECTIONS } from '@shared/habits';

const RUTINA_HISTORIAL_SKIP_KEYS = new Set([
  '_id',
  'id',
  'fecha',
  'config',
  'completitud',
  'completitudPorSeccion',
  'usuario',
  'metadata',
  'orden',
  'createdAt',
  'updatedAt',
  'nombre',
  'notas',
  'tipo',
  'historial',
  'completacionesSemana',
  '_expandedSections',
  'postponedFranjas',
  'habitDeferrals',
  'habitAdvances',
  'advancedTurns',
]);

function collectRutinaHistorialSections(rutina = {}) {
  const keys = new Set(HABIT_SECTIONS);
  Object.keys(rutina.config || {}).forEach((section) => {
    if (section !== '_metadata') keys.add(section);
  });
  Object.keys(rutina).forEach((key) => {
    if (RUTINA_HISTORIAL_SKIP_KEYS.has(key)) return;
    if (rutina[key] && typeof rutina[key] === 'object' && !Array.isArray(rutina[key])) {
      keys.add(key);
    }
  });
  return [...keys];
}

/**
 * Integra la respuesta de una marca. Solo toma lo que esa petición cambió: el resto de la
 * respuesta puede ser anterior a otras marcas y desharía clicks más nuevos.
 */
function mergeMarkResponse(prev, response, section, itemIds) {
  if (!response || typeof response !== 'object') return prev;
  // Primer guardado de un borrador: adoptar el registro del servidor sin perder lo marcado aquí
  const base = isRutinaDraftId(prev._id) ? { ...response, ...prev, isDraft: undefined } : prev;
  const next = { ...base, _id: response._id || prev._id };
  ['completitud', 'completitudPorSeccion', 'updatedAt'].forEach((key) => {
    if (response[key] !== undefined) next[key] = response[key];
  });

  const config = { ...(base.config || {}) };
  if (isRutinaDraftId(prev._id)) {
    Object.entries(response.config || {}).forEach(([key, items]) => {
      config[key] = { ...(config[key] || {}), ...items };
    });
  }
  const nextSection = { ...(base[section] || {}) };
  itemIds.forEach((itemId) => {
    if (response[section]?.[itemId] !== undefined) nextSection[itemId] = response[section][itemId];
    const itemConfig = response.config?.[section]?.[itemId];
    if (itemConfig) {
      config[section] = {
        ...(config[section] || {}),
        [itemId]: { ...(config[section]?.[itemId] || {}), ...itemConfig },
      };
    }
  });
  next.config = config;
  if (itemIds.length > 0) next[section] = nextSection;
  return next;
}

// Construye historial de completaciones por sección/ítem a partir del logger por día
// Forma: historial[section][itemId][YYYY-MM-DD] = true
const buildHistorialFromRutinas = (rutinasList = []) => {
  const historial = {};

  rutinasList.forEach(r => {
    let dateStr = null;
    try {
      dateStr = toISODateString(parseAPIDate(r.fecha));
    } catch {
      dateStr = null;
    }
    if (!dateStr) return;

    collectRutinaHistorialSections(r).forEach((section) => {
      const sec = r?.[section];
      if (!sec || typeof sec !== 'object') return;
      if (!historial[section]) historial[section] = {};
      Object.entries(sec).forEach(([itemId, completed]) => {
        if (!isHabitCompletedForHistorial(completed)) return;
        if (!historial[section][itemId]) historial[section][itemId] = {};
        // Un adelanto descuenta del período que cubre, no del día en que se hizo
        historial[section][itemId][getCompletionTurnDay(r, section, itemId, dateStr)] = true;
      });
    });
  });

  return historial;
};

const attachHistorial = (rutinasList = []) => {
  const historial = buildHistorialFromRutinas(rutinasList);
  const advancedTurns = buildAdvancedTurns(rutinasList);
  return rutinasList.map(r => ({ ...r, historial, advancedTurns }));
};

const sortByFechaDesc = (list) => [...list].sort(
  (a, b) => parseAPIDate(b.fecha) - parseAPIDate(a.fecha),
);

const RUTINAS_CACHE_KEY = 'attadia_rutinas_v1';
const INITIAL_RUTINAS_LIMIT = 14;
const FULL_RUTINAS_LIMIT = 90;

function getCurrentCachedUserId() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem('cachedUser');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.id || parsed?._id || null;
  } catch {
    return null;
  }
}

function readRutinasStorageCache() {
  if (typeof window === 'undefined') return null;
  const userId = getCurrentCachedUserId();
  if (!userId) return null;
  try {
    const raw = localStorage.getItem(RUTINAS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.userId !== userId || !Array.isArray(parsed.docs) || parsed.docs.length === 0) {
      return null;
    }
    return attachHistorial(parsed.docs);
  } catch {
    return null;
  }
}

function writeRutinasStorageCache(rutinasList) {
  if (typeof window === 'undefined' || !Array.isArray(rutinasList) || rutinasList.length === 0) return;
  const userId = getCurrentCachedUserId();
  if (!userId) return;
  try {
    // Guardar solo la ventana reciente sin el historial derivado para carga instantánea (SWR)
    const compactDocs = rutinasList
      .filter((doc) => !isRutinaDraftId(doc?._id))
      .slice(0, INITIAL_RUTINAS_LIMIT)
      .map((doc) => {
      if (!doc || typeof doc !== 'object') return doc;
      const { historial: _omitHist, advancedTurns: _omitTurns, ...rest } = doc;
      return rest;
    });
    localStorage.setItem(RUTINAS_CACHE_KEY, JSON.stringify({
      userId,
      docs: compactDocs,
      ts: Date.now(),
    }));
  } catch {
    // Silenciar errores de cuota/serialización
  }
}

/** Cuánto se recuerda una marca ya guardada, para no deshacerla con una lectura que salió antes. */
const MARK_MEMORY_MS = 60_000;
const SAVE_RETRY_DELAYS_MS = [1000, 3000];

/** Guarda en el registro qué turno cubre cada marca (null = el de ese día). */
function withAdvances(rutina, section, advances) {
  if (!advances) return rutina;
  const habitAdvances = rutina.habitAdvances || {};
  return {
    ...rutina,
    habitAdvances: { ...habitAdvances, [section]: { ...(habitAdvances[section] || {}), ...advances } },
  };
}

/**
 * Lista del servidor + lo que aún no puede reflejar: marcas en vuelo o guardadas después de
 * pedirla (`since`), días recién creados y días sueltos anteriores a lo que devuelve la lista.
 */
function reconcileServerList(serverList, localList, marks, since) {
  const pending = [...marks.values()].filter((m) => !m.doneAt || m.doneAt >= since);
  const byDay = new Map(serverList.map((r) => [getRutinaDayKey(r), r]));
  const oldest = serverList.length > 0
    ? serverList.reduce((min, r) => (getRutinaDayKey(r) < min ? getRutinaDayKey(r) : min), '9999')
    : '';

  localList.forEach((r) => {
    const day = getRutinaDayKey(r);
    if (!day || byDay.has(day)) return;
    if (day < oldest || pending.some((m) => m.day === day)) byDay.set(day, r);
  });
  pending.forEach(({ day, section, itemId, value, advances }) => {
    const r = byDay.get(day);
    if (!r) return;
    byDay.set(day, withAdvances(
      { ...r, [section]: { ...(r[section] || {}), [itemId]: value } },
      section,
      advances,
    ));
  });
  return [...byDay.values()];
}

// Crear el contexto
const RutinasContext = createContext();

/**
 * Hook personalizado para usar el contexto de rutinas
 */
export const useRutinas = () => {
  const context = useContext(RutinasContext);
  if (!context) {
    throw new Error('useRutinas debe usarse dentro de un RutinasProvider');
  }
  return context;
};

// Provider del contexto
export const RutinasProvider = ({ children }) => {
  const location = useLocation();
  const undoScope = resolveUndoScope(location.pathname);
  const undoRecorder = useScopedActionHistory(undoScope);

  const initialCacheRef = React.useRef(undefined);
  if (initialCacheRef.current === undefined) {
    initialCacheRef.current = readRutinasStorageCache();
  }
  const initialCache = initialCacheRef.current;

  // Estados básicos (hidratados desde caché local SWR si existe para el usuario actual)
  const [rutinas, setRutinas] = useState(() => initialCache ?? []);
  const [loading, setLoading] = useState(() => !initialCache);
  const [error, setError] = useState(null);
  const [today, setToday] = useState(() => formatDateForAPI(getNormalizedToday()));
  const [viewDate, setViewDateState] = useState(() => startOfDay(getNormalizedToday()));
  // Desde qué día se sabe si hay registro: null = aún sin cargar, '' = todo el historial
  const [loadedFrom, setLoadedFrom] = useState(null);
  const [checkedDays, setCheckedDays] = useState(() => new Set());

  // El día que se ve lo decide solo la navegación; una recarga de datos nunca lo cambia
  const rutina = useMemo(() => {
    const day = formatDateForAPI(viewDate);
    return rutinas.find((r) => getRutinaDayKey(r) === day) ?? null;
  }, [rutinas, viewDate]);

  const { enqueueSnackbar } = useSnackbar();
  const uiContext = React.useContext(UISettingsContext);
  const autoUpdateHabitPreferences = uiContext?.autoUpdateHabitPreferences || (() => {});

  // Mantener referencias estables para evitar recrear callbacks en cada toggle
  const rutinasRef = React.useRef(rutinas);
  const rutinaRef = React.useRef(rutina);
  const initialHydratedRutinasRef = React.useRef(initialCache ?? null);
  const fullHistoryLoadedRef = React.useRef(false);
  const serverLoadedRef = React.useRef(false);
  const backgroundHistoryInFlightRef = React.useRef(false);
  const backgroundHistoryTimerRef = React.useRef(null);
  // Marcas recientes: `${day}:${section}:${itemId}` -> { seq, value, day, section, itemId, doneAt }
  // Impide que una respuesta vieja del servidor pise un click optimista más nuevo.
  const marksRef = React.useRef(new Map());
  const markSeqRef = React.useRef(0);
  // Deduplica llamadas concurrentes a fetchRutinas (AgendaCalendarPage + HabitCarouselStrip la disparan al montar)
  const fetchRutinasInFlightRef = React.useRef(null);
  useEffect(() => {
    if (rutinas.length > 0 && rutinas !== initialHydratedRutinasRef.current) {
      writeRutinasStorageCache(rutinas);
    }
  }, [rutinas]);
  rutinaRef.current = rutina;

  /** Único punto que cambia la lista. El ref se actualiza ya: dos clicks seguidos no se pisan. */
  const updateRutinas = useCallback((updater) => {
    const next = attachHistorial(sortByFechaDesc(updater(rutinasRef.current)));
    rutinasRef.current = next;
    setRutinas(next);
  }, []);

  /** Guardados con la misma clave, uno detrás de otro. */
  const saveQueuesRef = React.useRef(new Map());
  const enqueueSave = useCallback((key, save) => {
    const queues = saveQueuesRef.current;
    // Sin respuesta del servidor (corte breve de señal) se reintenta: guardar dos veces lo mismo no cambia nada
    const saveWithRetry = async (attempt = 0) => {
      try {
        return await save();
      } catch (error) {
        const status = error?.response?.status;
        const isTransient = !status || status === 502 || status === 503 || status === 504;
        if (!isTransient || attempt >= SAVE_RETRY_DELAYS_MS.length) throw error;
        await new Promise((resolve) => { setTimeout(resolve, SAVE_RETRY_DELAYS_MS[attempt]); });
        return saveWithRetry(attempt + 1);
      }
    };
    const run = (queues.get(key) ?? Promise.resolve()).catch(() => {}).then(() => saveWithRetry());
    queues.set(key, run);
    const clear = () => { if (queues.get(key) === run) queues.delete(key); };
    run.then(clear, clear);
    return run;
  }, []);

  const setViewDate = useCallback((date) => {
    if (!date) return;
    const next = startOfDay(date);
    setViewDateState((prev) => (prev.getTime() === next.getTime() ? prev : next));
  }, []);

  // Al cambiar el día (medianoche o volver a la app), avanzar solo si se estaba viendo «hoy»
  useEffect(() => {
    const syncToday = () => {
      if (document.visibilityState === 'hidden') return;
      const now = getNormalizedToday();
      const nowStr = formatDateForAPI(now);
      if (nowStr === today) return;
      setToday(nowStr);
      setViewDateState((prev) => (formatDateForAPI(prev) === today ? startOfDay(now) : prev));
    };
    const timer = setInterval(syncToday, 30_000);
    document.addEventListener('visibilitychange', syncToday);
    window.addEventListener('focus', syncToday);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', syncToday);
      window.removeEventListener('focus', syncToday);
    };
  }, [today]);

  useEffect(() => () => {
    if (backgroundHistoryTimerRef.current != null) {
      if (typeof window !== 'undefined' && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(backgroundHistoryTimerRef.current);
      } else {
        clearTimeout(backgroundHistoryTimerRef.current);
      }
      backgroundHistoryTimerRef.current = null;
    }
  }, []);

  // Función para manejo de errores
  const handleError = useCallback((error, context, fallbackMessage) => {
    const message = error?.message || fallbackMessage;
    console.error(`[RutinasContext] ${context}:`, error);
    enqueueSnackbar(message, { variant: 'error' });
  }, [enqueueSnackbar]);

  const applyRutinasFromServer = useCallback((rutinaList, { since, limit }) => {
    serverLoadedRef.current = true;
    updateRutinas((local) => reconcileServerList(rutinaList, local, marksRef.current, since));
    const from = rutinaList.length < limit
      ? ''
      : rutinaList.map(getRutinaDayKey).sort()[0];
    setLoadedFrom((prev) => (prev === null || from < prev ? from : prev));
  }, [updateRutinas]);

  // Hidratación diferida del historial completo (90 días) sin bloquear el carrusel inicial
  const scheduleFullHistoryHydration = useCallback(() => {
    if (fullHistoryLoadedRef.current || backgroundHistoryInFlightRef.current) return;
    if (backgroundHistoryTimerRef.current != null) return;

    const runFullHistory = async () => {
      backgroundHistoryTimerRef.current = null;
      if (fullHistoryLoadedRef.current || backgroundHistoryInFlightRef.current) return;
      backgroundHistoryInFlightRef.current = true;
      try {
        const since = Date.now();
        const data = await rutinasService.getRutinas({ limit: FULL_RUTINAS_LIMIT });
        const rutinaList = Array.isArray(data) ? data : (data?.docs || []);
        if (!Array.isArray(rutinaList)) return;
        fullHistoryLoadedRef.current = true;
        applyRutinasFromServer(rutinaList, { since, limit: FULL_RUTINAS_LIMIT });
      } catch (err) {
        if (!err?.cancelado) {
          console.warn('[RutinasContext] Hidratación lazy de historial falló:', err);
        }
      } finally {
        backgroundHistoryInFlightRef.current = false;
      }
    };

    const ric = typeof window !== 'undefined' && window.requestIdleCallback;
    backgroundHistoryTimerRef.current = ric
      ? window.requestIdleCallback(runFullHistory, { timeout: 1200 })
      : setTimeout(runFullHistory, 150);
  }, [applyRutinasFromServer]);

  // Cargar rutinas (2 etapas: ventana rápida de 14 días para primer render + historial completo lazy)
  const fetchRutinas = useCallback(async (forceReload = false) => {
    if (!forceReload && fetchRutinasInFlightRef.current) {
      return fetchRutinasInFlightRef.current;
    }

    const run = (async () => {
    try {
      // Solo mostrar loading bloqueante en arranque frío (sin datos en caché SWR)
      if (rutinasRef.current.length === 0) {
        setLoading(true);
      }
      setError(null);

      const shouldFetchFull = Boolean(forceReload || fullHistoryLoadedRef.current);
      const limit = shouldFetchFull ? FULL_RUTINAS_LIMIT : INITIAL_RUTINAS_LIMIT;

      const since = Date.now();
      const data = await rutinasService.getRutinas({ limit });
      const rutinaList = Array.isArray(data) ? data : (data.docs || []);
      
      if (!Array.isArray(rutinaList)) {
        setError('Formato de datos incorrecto');
        return;
      }

      if (shouldFetchFull || rutinaList.length < limit) {
        fullHistoryLoadedRef.current = true;
      }

      applyRutinasFromServer(rutinaList, { since, limit });

      if (!fullHistoryLoadedRef.current) {
        scheduleFullHistoryHydration();
      }
      
    } catch (error) {
      console.error('[RutinasContext] Error al cargar rutinas:', error);
      if (!error.cancelado) {
        setError('No se pudieron cargar las rutinas');
        enqueueSnackbar('Error al cargar las rutinas', { variant: 'error' });
      }
    } finally {
      setLoading(false);
    }
    })();

    fetchRutinasInFlightRef.current = run;
    try {
      return await run;
    } finally {
      fetchRutinasInFlightRef.current = null;
    }
  }, [enqueueSnackbar, applyRutinasFromServer, scheduleFullHistoryHydration]);

  /** Incorpora un registro del servidor sin cambiar el día que se está viendo. */
  const upsertRutina = useCallback((doc) => {
    const day = getRutinaDayKey(doc);
    if (!day) return;
    updateRutinas((list) => {
      const local = list.find((r) => getRutinaDayKey(r) === day);
      const [merged] = reconcileServerList([doc], local ? [local] : [], marksRef.current, 0);
      return [...list.filter((r) => r !== local), merged];
    });
  }, [updateRutinas]);

  /** ¿Se sabe si ese día tiene registro? Si no, no se lo puede mostrar como vacío. */
  const isDayKnown = useCallback((day) => (
    checkedDays.has(day)
    || (loadedFrom !== null && day >= loadedFrom)
    || rutinas.some((r) => getRutinaDayKey(r) === day)
  ), [checkedDays, loadedFrom, rutinas]);

  const dayRequestsRef = React.useRef(new Map());
  const requestDay = useCallback((day, request) => {
    const inFlight = dayRequestsRef.current.get(day);
    if (inFlight) return inFlight;
    const run = request().finally(() => dayRequestsRef.current.delete(day));
    dayRequestsRef.current.set(day, run);
    return run;
  }, []);

  /** Consulta un día anterior a lo cargado. No lo crea. */
  const loadDay = useCallback((day) => requestDay(day, async () => {
    const doc = await rutinasService.getDay(day);
    if (doc) upsertRutina(doc);
    setCheckedDays((prev) => new Set(prev).add(day));
    return doc;
  }), [requestDay, upsertRutina]);

  /** Crea el registro de hoy si falta. Los días pasados se crean con su primera marca. */
  const ensureToday = useCallback(async () => {
    const day = formatDateForAPI(getNormalizedToday());
    // Primero la lista del servidor: la caché local no alcanza para saber si hoy ya existe
    if (!serverLoadedRef.current) await fetchRutinas();
    if (!serverLoadedRef.current) return null;
    const existing = rutinasRef.current.find((r) => getRutinaDayKey(r) === day);
    if (existing && !isRutinaDraftId(existing._id)) return existing;
    return requestDay(day, async () => {
      const doc = await rutinasService.saveDay(day, {});
      upsertRutina(doc);
      return doc;
    });
  }, [fetchRutinas, requestDay, upsertRutina]);

  // Cargar una rutina específica por ID y verla
  const getRutinaById = useCallback(async (rutinaId) => {
    if (!rutinaId) return null;
    try {
      let doc = rutinasRef.current.find((r) => r._id === rutinaId);
      if (!doc) {
        doc = await rutinasService.getRutinaById(rutinaId);
        upsertRutina(doc);
      }
      setViewDate(parseAPIDate(doc.fecha));
      return doc;
    } catch (error) {
      console.error(`[RutinasContext] Error al cargar rutina con ID ${rutinaId}:`, error);
      enqueueSnackbar(`Error al cargar rutina: ${error.message}`, { variant: 'error' });
      return null;
    }
  }, [enqueueSnackbar, setViewDate, upsertRutina]);

  /** Registro de un id, real o borrador. El id de un borrador sigue valiendo tras guardarse. */
  const resolveRecord = useCallback((rutinaId) => {
    const list = rutinasRef.current;
    if (!isRutinaDraftId(rutinaId)) {
      const record = list.find((r) => r._id === rutinaId) || null;
      return { day: getRutinaDayKey(record), record };
    }
    const day = rutinaId.slice(rutinaId.indexOf(':') + 1);
    return { day, record: list.find((r) => getRutinaDayKey(r) === day) || null };
  }, []);

  /** Cambia un día en la lista; si no tenía registro, agrega el borrador. */
  const patchDay = useCallback((day, patch) => {
    updateRutinas((list) => {
      if (list.some((r) => getRutinaDayKey(r) === day)) {
        return list.map((r) => (getRutinaDayKey(r) === day ? patch(r) : r));
      }
      const draft = buildDraftRutinaForDate({
        date: day,
        habits: null,
        habitsPreferences: getCachedHabitsPreferences() || {},
        rutinas: list,
      });
      return [...list, patch(draft)];
    });
  }, [updateRutinas]);

  // Parche local de sección (checkmarks) para que la navegación (% y contadores) se actualice sin refresh global
  const patchRutinaSection = useCallback((rutinaId, section, nextSectionData, options = {}) => {
    if (!rutinaId || !section || !nextSectionData) return;

    const { recordUndo = false } = options;
    const { day, record } = resolveRecord(rutinaId);
    if (!day) return;

    if (recordUndo && undoScope && SCOPES_WITH_RUTINA_UNDO.has(undoScope)) {
      const beforeSection = record?.[section] || {};
      recordRutinaSectionDiff(undoRecorder, rutinaId, section, beforeSection, { ...beforeSection, ...nextSectionData });
    }

    patchDay(day, (r) => ({ ...r, [section]: { ...(r[section] || {}), ...nextSectionData } }));
  }, [patchDay, resolveRecord, undoScope, undoRecorder]);

  // Marcar un ítem como completado (optimista + protegido contra respuestas viejas en vuelo)
  // `advances`: { [itemId]: 'YYYY-MM-DD' } si la marca cubre el turno de otro día
  const markItemComplete = useCallback(async (rutinaId, section, data, { advances: newAdvances } = {}) => {
    if (!rutinaId || !section || !data) {
      console.error('[RutinasContext] Datos incompletos para marcar ítem');
      return;
    }

    const { day, record } = resolveRecord(rutinaId);
    if (!day) return;

    const entries = Object.entries(data);
    const itemIds = entries.map(([itemId]) => itemId);
    const previousValues = Object.fromEntries(
      itemIds.map((itemId) => [itemId, record?.[section]?.[itemId]]),
    );

    // Cambiar una marca adelantada (p. ej. desmarcarla) libera el turno que cubría
    const previousAdvances = Object.fromEntries(
      itemIds.map((itemId) => [itemId, record?.habitAdvances?.[section]?.[itemId] ?? null]),
    );
    const hasAdvances = itemIds.some((itemId) => previousAdvances[itemId] || newAdvances?.[itemId]);
    const advances = hasAdvances
      ? Object.fromEntries(itemIds.map((itemId) => [itemId, newAdvances?.[itemId] ?? null]))
      : null;

    const marks = marksRef.current;
    const now = Date.now();
    marks.forEach((mark, key) => {
      if (mark.doneAt && now - mark.doneAt > MARK_MEMORY_MS) marks.delete(key);
    });

    const seq = markSeqRef.current + 1;
    markSeqRef.current = seq;
    const keyOf = (itemId) => `${day}:${section}:${itemId}`;
    const isCurrent = (itemId) => marks.get(keyOf(itemId))?.seq === seq;
    entries.forEach(([itemId, value]) => {
      marks.set(keyOf(itemId), {
        seq, value, day, section, itemId, doneAt: null, advances: advances && { [itemId]: advances[itemId] },
      });
    });

    // 1) Optimista inmediato: una sola fuente de verdad para Ahora, Luego, Hecho y contadores.
    patchDay(day, (r) => withAdvances(
      { ...r, [section]: { ...(r[section] || {}), ...data } },
      section,
      advances,
    ));

    const body = { [section]: data, ...(advances ? { habitAdvances: { [section]: advances } } : null) };
    try {
      // Las marcas del mismo hábito se guardan en orden: si no, un doble toque podría quedar al revés
      const response = await enqueueSave(`${day}:${section}:${itemIds.join()}`, () => {
        const latest = resolveRecord(rutinaId).record;
        return latest && !isRutinaDraftId(latest._id)
          ? rutinasService.updateRutina(latest._id, body)
          : rutinasService.saveDay(day, body);
      });

      // 2) Reconciliar solo lo que ningún click posterior haya cambiado.
      const settled = itemIds.filter(isCurrent);
      settled.forEach((itemId) => {
        const mark = marks.get(keyOf(itemId));
        marks.set(keyOf(itemId), {
          ...mark,
          value: response?.[section]?.[itemId] ?? mark.value,
          doneAt: Date.now(),
        });
      });
      patchDay(day, (r) => mergeMarkResponse(r, response, section, settled));

      if (undoScope && SCOPES_WITH_RUTINA_UNDO.has(undoScope)) {
        entries.forEach(([itemId, newValue]) => {
          recordRutinaSectionAction(undoRecorder, {
            rutinaId: response?._id || rutinaId,
            section,
            itemId,
            newValue,
            previousValue: previousValues[itemId],
          });
        });
      }

      return response;
    } catch (error) {
      // Revertir solo los ítems que no hayan sido sobreescritos por un click posterior.
      const failed = itemIds.filter(isCurrent);
      failed.forEach((itemId) => marks.delete(keyOf(itemId)));
      if (failed.length > 0) {
        patchDay(day, (r) => {
          const nextSection = { ...(r[section] || {}) };
          failed.forEach((itemId) => {
            if (previousValues[itemId] === undefined) delete nextSection[itemId];
            else nextSection[itemId] = previousValues[itemId];
          });
          return withAdvances(
            { ...r, [section]: nextSection },
            section,
            advances && Object.fromEntries(failed.map((itemId) => [itemId, previousAdvances[itemId]])),
          );
        });
      }

      console.error('[RutinasContext] Error al marcar ítem:', error);
      enqueueSnackbar('No se pudo guardar la marca', { variant: 'error', preventDuplicate: true });
      throw error;
    }
  }, [enqueueSave, enqueueSnackbar, patchDay, resolveRecord, undoScope, undoRecorder]);

  /** Marca un hábito como hecho hoy desde la vista de otro día; `turn` es el turno que cubre. */
  const markDoneToday = useCallback((section, itemId, value, turn = null) => {
    const day = formatDateForAPI(getNormalizedToday());
    const record = rutinasRef.current.find((r) => getRutinaDayKey(r) === day);
    return markItemComplete(
      record?._id || getRutinaDraftId(day),
      section,
      { [itemId]: value },
      { advances: { [itemId]: turn } },
    );
  }, [markItemComplete]);

  const deferHabitItem = useCallback(async (rutinaId, section, itemId, action, options = {}) => {
    if (!rutinaId || !section || !itemId || !action) return null;

    const payload = buildDeferralPayload(action, options);
    const { day, record } = resolveRecord(rutinaId);
    if (!payload || !day) return null;

    const previous = record?.habitDeferrals?.[section]?.[itemId];
    patchDay(day, (r) => ({ ...r, habitDeferrals: buildHabitDeferralUpdate(r, section, itemId, payload) }));

    try {
      // En orden y leyendo lo último: cada guardado envía todos los aplazamientos del día
      const response = await enqueueSave(`${day}:habitDeferrals`, () => {
        const latest = resolveRecord(rutinaId).record;
        const body = { habitDeferrals: latest?.habitDeferrals || {} };
        return latest && !isRutinaDraftId(latest._id)
          ? rutinasService.updateRutina(latest._id, body)
          : rutinasService.saveDay(day, body);
      });
      patchDay(day, (r) => mergeMarkResponse(r, response, section, []));
      return response;
    } catch (error) {
      patchDay(day, (r) => {
        const items = { ...(r.habitDeferrals?.[section] || {}) };
        if (previous === undefined) delete items[itemId];
        else items[itemId] = previous;
        return { ...r, habitDeferrals: { ...(r.habitDeferrals || {}), [section]: items } };
      });
      console.error('[RutinasContext] Error al aplazar hábito:', error);
      enqueueSnackbar('No se pudo actualizar el hábito', { variant: 'error' });
      throw error;
    }
  }, [enqueueSave, enqueueSnackbar, patchDay, resolveRecord]);

  /** @deprecated use deferHabitItem with HABIT_DEFERRAL_ACTION.POSTPONE */
  const postponeHabitFranja = useCallback(async (rutinaId, section, itemId, franja) => {
    return deferHabitItem(rutinaId, section, itemId, HABIT_DEFERRAL_ACTION.IGNORE, { franja });
  }, [deferHabitItem]);

  // Parche local de config para un ítem (refresca SOLO lo necesario sin recargar toda la página)
  const patchRutinaItemConfig = useCallback((rutinaId, section, itemId, nextConfig) => {
    if (!rutinaId || !section || !itemId || !nextConfig) {
      return;
    }

    updateRutinas((list) => list.map((r) => (r._id !== rutinaId ? r : {
      ...r,
      config: {
        ...(r.config || {}),
        [section]: {
          ...(r.config?.[section] || {}),
          [itemId]: { ...(r.config?.[section]?.[itemId] || {}), ...nextConfig },
        },
      },
    })));
  }, [updateRutinas]);

  // Actualizar preferencia de hábito del usuario (preferencias globales + rutina actual)
  // IMPORTANTE: Esta función debe definirse ANTES de updateItemConfiguration porque updateItemConfiguration la usa
  const updateUserHabitPreference = useCallback(async (
    section,
    itemId,
    config,
    applyToCurrentRutina = true,
    applyFromDate = null,
    applyScope = 'forward',
  ) => {
    const applyFrom = applyFromDate || formatDateForAPI(getNormalizedToday());
    const scope = (applyScope || 'forward').toString().toLowerCase();
    try {
      const normalizedConfig = {
        tipo: (config.tipo || 'DIARIO').toUpperCase(),
        frecuencia: Number(config.frecuencia || 1),
        activo: config.activo !== undefined ? Boolean(config.activo) : true,
        periodo: config.periodo || 'CADA_DIA',
        diasSemana: Array.isArray(config.diasSemana) ? [...config.diasSemana] : [],
        diasMes: Array.isArray(config.diasMes) ? [...config.diasMes] : [],
        horarios: normalizeTimeOfDay(config.horarios),
        esPreferenciaUsuario: true,
        ultimaActualizacion: new Date().toISOString()
      };

      await clienteAxios.put('/api/users/preferences/habits', {
        habits: {
          [section]: {
            [itemId]: normalizedConfig
          }
        },
        applyFrom,
        applyScope: scope,
      }, { params: { applyFrom, applyScope: scope } });

      invalidateHabitsPreferencesCache();

      if (applyToCurrentRutina) {
        // Mismos días que cambia el servidor, sin importar cuál se esté viendo
        updateRutinas((list) => list.map((r) => {
          const day = getRutinaDayKey(r);
          const applies = scope === 'day' ? day === applyFrom : day >= applyFrom;
          if (!applies) return r;
          return {
            ...r,
            config: {
              ...(r.config || {}),
              [section]: { ...(r.config?.[section] || {}), [itemId]: normalizedConfig },
            },
          };
        }));
      }

      return { updated: true, config: normalizedConfig, applyScope: scope };
    } catch (error) {
      console.error('[RutinasContext] Error al actualizar preferencia de hábito:', error);
      enqueueSnackbar('Error al actualizar preferencia', { variant: 'error' });
      return { updated: false, error: error.message };
    }
  }, [enqueueSnackbar, updateRutinas]);

  // Actualizar configuración de ítems
  const updateItemConfiguration = useCallback(async (section, itemId, config, options = {}) => {
    const {
      isGlobal = autoUpdateHabitPreferences,
      rutinaId = null,
      applyFromDate = null,
      applyScope: applyScopeOption = null,
    } = options;
    
    if (!section || !itemId || !config) {
      handleError(new Error('Datos incompletos para actualizar configuración'), 'updateItemConfiguration', 'Datos incompletos');
      return { updated: false, error: "Datos incompletos" };
    }

    const targetRutinaId = rutinaId || rutina?._id;
    if (!targetRutinaId) {
      handleError(new Error('No hay rutina para actualizar'), 'updateItemConfiguration', 'No hay rutina actual');
      return { updated: false, error: "No hay rutina actual" };
    }

    const { day: targetDay, record: targetRutinaRecord } = resolveRecord(targetRutinaId);
    const effectiveApplyFrom = applyFromDate || resolveHabitConfigApplyFrom(targetDay);
    const dayMode = getRutinaDayMode(targetDay);
    // Histórico: solo ese día. Hoy/futuro: forward (default). Override vía options.applyScope.
    const effectiveApplyScope = applyScopeOption
      || (dayMode === 'historical' ? 'day' : 'forward');

    try {
      const originalConfig = targetRutinaRecord?.config?.[section]?.[itemId]
        ? { ...targetRutinaRecord.config[section][itemId] }
        : null;

      // Normalizar configuración - incluir todos los campos necesarios
      const normalizedConfig = {
        tipo: (config.tipo || 'DIARIO').toUpperCase(),
        frecuencia: Number(config.frecuencia || 1),
        activo: config.activo !== undefined ? Boolean(config.activo) : true,
        periodo: config.periodo || 'CADA_DIA',
        diasSemana: Array.isArray(config.diasSemana) ? [...config.diasSemana] : [],
        diasMes: Array.isArray(config.diasMes) ? [...config.diasMes] : [],
        horarios: normalizeTimeOfDay(config.horarios),
        esPreferenciaUsuario: config.esPreferenciaUsuario !== undefined ? Boolean(config.esPreferenciaUsuario) : true,
        ultimaActualizacion: new Date().toISOString()
      };

      // Actualizar preferencias globales si es necesario
      if (isGlobal) {
        try {
          const prefResult = await updateUserHabitPreference(
            section,
            itemId,
            normalizedConfig,
            true,
            effectiveApplyFrom,
            effectiveApplyScope,
          );
          if (!prefResult || !prefResult.updated) {
            console.warn(`[RutinasContext] updateUserHabitPreference no completó correctamente para ${section}.${itemId}`);
          }
        } catch (prefError) {
          console.error(`[RutinasContext] Error al actualizar preferencia global:`, prefError);
        }
      }

      const updateData = {
        config: {
          [section]: { [itemId]: normalizedConfig },
        },
      };

      const currentItemValue = targetRutinaRecord?.[section]?.[itemId];
      const reshapedValue = ensureHabitCompletionShape(currentItemValue, normalizedConfig);
      if (rutinaItemValuesDiffer(currentItemValue, reshapedValue)) {
        updateData[section] = { [itemId]: reshapedValue };
      }

      if (targetRutinaRecord && !isRutinaDraftId(targetRutinaRecord._id)) {
        await rutinasService.updateRutina(targetRutinaRecord._id, updateData);
        patchRutinaItemConfig(targetRutinaRecord._id, section, itemId, normalizedConfig);
      } else {
        upsertRutina(await rutinasService.saveDay(targetDay, updateData));
      }

      if (SCOPES_WITH_RUTINA_UNDO.has(undoScope)) {
        recordRutinaConfigAction(undoRecorder, {
          rutinaId: targetRutinaId,
          section,
          itemId,
          newConfig: normalizedConfig,
          originalConfig,
          isGlobal,
        });
      }
      
      enqueueSnackbar(
        effectiveApplyScope === 'day'
          ? 'Configuración guardada (solo este día)'
          : effectiveApplyFrom === formatDateForAPI(getNormalizedToday())
            ? 'Configuración guardada'
            : `Configuración aplicada desde ${effectiveApplyFrom}`,
        { variant: 'success' },
      );
      return {
        updated: true,
        config: normalizedConfig,
        applyFrom: effectiveApplyFrom,
        applyScope: effectiveApplyScope,
      };
        
    } catch (error) {
      handleError(error, 'updateItemConfiguration', 'Error inesperado al actualizar configuración');
      return { updated: false, error: error.message };
    }
  }, [rutina, enqueueSnackbar, handleError, autoUpdateHabitPreferences, patchRutinaItemConfig, resolveRecord, updateUserHabitPreference, upsertRutina, undoScope, undoRecorder]);

  // Eliminar una rutina
  const deleteRutina = useCallback(async (rutinaId) => {
    if (!rutinaId) {
      console.warn('[RutinasContext] ID de rutina no proporcionado para eliminar');
      return false;
    }
    try {
      setLoading(true);
      const rutinaToDelete = rutinas.find((r) => r._id === rutinaId) || rutina;
      await rutinasService.deleteRutina(rutinaId);
      updateRutinas((list) => list.filter((r) => r._id !== rutinaId));
      if (SCOPES_WITH_RUTINA_UNDO.has(undoScope) && rutinaToDelete) {
        recordRutinaCrudAction(undoRecorder, ACTION_TYPES.DELETE, null, rutinaToDelete);
      }
      enqueueSnackbar('Rutina eliminada correctamente', { variant: 'success' });
      return true;
    } catch (error) {
      console.error(`[RutinasContext] Error al eliminar rutina:`, error);
      enqueueSnackbar(`Error al eliminar rutina: ${error.message}`, { variant: 'error' });
      return false;
    } finally {
      setLoading(false);
    }
  }, [rutina, rutinas, enqueueSnackbar, undoScope, undoRecorder, updateRutinas]);

  // Sincronizar rutina con configuración global
  const syncRutinaWithGlobal = useCallback(async (rutinaId) => {
    if (!rutinaId || rutinaId === 'new') {
      console.warn('[RutinasContext] No se puede sincronizar una rutina sin ID');
      return Promise.reject(new Error('ID de rutina inválido'));
    }
    
    try {
      setLoading(true);
      const resultado = await rutinasService.syncRutinaWithGlobal(rutinaId);
      
      if (resultado.updated) {
        enqueueSnackbar('Rutina sincronizada correctamente con configuración global', { variant: 'success' });
        if (rutina && rutina._id === rutinaId) {
          getRutinaById(rutinaId);
        }
      } else {
        enqueueSnackbar('No fue necesario sincronizar la rutina', { variant: 'info' });
      }
      
      return resultado;
    } catch (error) {
      console.error(`[RutinasContext] Error sincronizando rutina:`, error);
      enqueueSnackbar(`Error: ${error.message}`, { variant: 'error' });
      return { updated: false, error: error.message };
    } finally {
      setLoading(false);
    }
  }, [enqueueSnackbar, rutina, getRutinaById]);

  // La rutina inicial ya se establece en fetchRutinas; evitamos re-ejecuciones aquí para no duplicar llamadas
  // y reducir renders redundantes en desarrollo con React.StrictMode

  // Valores a exponer en el contexto
  const contextValue = useMemo(() => ({
    rutina,
    rutinas,
    loading,
    error,
    today,
    viewDate,
    setViewDate,
    isDayKnown,
    historyReady: loadedFrom !== null,
    loadDay,
    ensureToday,
    fetchRutinas,
    getRutinaById,
    markItemComplete,
    markDoneToday,
    deferHabitItem,
    postponeHabitFranja,
    updateItemConfiguration,
    patchRutinaItemConfig,
    patchRutinaSection,
    deleteRutina,
    syncRutinaWithGlobal,
    updateUserHabitPreference
  }), [
    rutina,
    rutinas,
    loading,
    error,
    today,
    viewDate,
    setViewDate,
    isDayKnown,
    loadedFrom,
    loadDay,
    ensureToday,
    fetchRutinas,
    getRutinaById,
    markItemComplete,
    deferHabitItem,
    postponeHabitFranja,
    updateItemConfiguration,
    patchRutinaItemConfig,
    patchRutinaSection,
    deleteRutina,
    syncRutinaWithGlobal,
    updateUserHabitPreference,
    markDoneToday,
  ]);

  return (
    <RutinasContext.Provider value={contextValue}>
      {children}
    </RutinasContext.Provider>
  );
};

export default RutinasContext;