import React, { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Box } from '@mui/material';
import { addDays, differenceInCalendarDays, subDays } from 'date-fns';
import { useRutinas } from '../../context/RutinasContext.jsx';
import { formatDateForAPI, parseAPIDate } from '@shared/utils/dateUtils';
import { getRutinaPageContentShellSx } from '../../styles/rutinaPageStyles.js';
import RutinaDayView from '../../RutinaDayView';
import RutinaDayStatus from '../../components/RutinaDayStatus';
import useRutinaDay from '../../hooks/useRutinaDay';
import RutinaDayGrid from './RutinaDayGrid';

const PAGE_DAYS = 30;
/** Días que quedan por delante o por detrás cuando se agregan más. */
const EDGE_DAYS = 5;
const SETTLE_MS = 140;

const feedSx = {
  flex: 1,
  minHeight: 0,
  overflowY: 'auto',
  overflowX: 'hidden',
  scrollSnapType: 'y mandatory',
  overscrollBehaviorY: 'contain',
  scrollbarWidth: 'none',
  '&::-webkit-scrollbar': { display: 'none' },
};

// Si el contenido no entra, primero se desplaza el día y recién al llegar al borde se pasa al siguiente
const daySx = {
  height: '100%',
  overflowY: 'auto',
  overflowX: 'hidden',
  scrollSnapAlign: 'start',
  scrollSnapStop: 'always',
  scrollbarWidth: 'none',
  '&::-webkit-scrollbar': { display: 'none' },
};

const daysAhead = (day) => formatDateForAPI(addDays(parseAPIDate(day), PAGE_DAYS));

const RutinaFeedDay = memo(({ day }) => {
  const { rutina, dayMode, readOnly, loading, failed, retry } = useRutinaDay(day);

  return (
    <Box sx={{ ...getRutinaPageContentShellSx(true), minHeight: '100%', display: 'flex', flexDirection: 'column', pt: 1 }}>
      {loading && <RutinaDayStatus failed={failed} onRetry={retry} />}
      {!loading && (dayMode === 'historical' || dayMode === 'future') && (
        <RutinaDayGrid rutina={rutina} readOnly={readOnly} />
      )}
      {!loading && dayMode !== 'historical' && dayMode !== 'future' && (
        <RutinaDayView rutina={rutina} readOnly={readOnly} />
      )}
    </Box>
  );
});
RutinaFeedDay.displayName = 'RutinaFeedDay';

/**
 * Días en vertical, uno por pantalla: hacia abajo se retrocede en el tiempo y hacia arriba se
 * avanza, sin tope en ningún sentido.
 * El desplazamiento es nativo (scroll-snap); solo se montan el día visible y sus vecinos.
 */
export default function RutinaDayFeed() {
  const { today, viewDate, setViewDate } = useRutinas();
  const viewDay = formatDateForAPI(viewDate);

  const scrollerRef = useRef(null);
  const settleTimerRef = useRef(null);
  // Día al que lleva una flecha o el calendario; mientras dura, el scroll no cambia la fecha
  const targetRef = useRef(null);
  // Días informados por el propio scroll: al volver como viewDate no deben mover nada
  const reportedRef = useRef(new Set());

  // El primer día de la lista es futuro y solo avanza: siempre queda por dónde seguir deslizando
  const [newest, setNewest] = useState(() => daysAhead(viewDay > today ? viewDay : today));
  const [count, setCount] = useState(PAGE_DAYS * 2);

  const newestDate = parseAPIDate(newest);
  const indexOf = (day) => differenceInCalendarDays(newestDate, parseAPIDate(day));
  const viewIndex = indexOf(viewDay);
  if (viewIndex < EDGE_DAYS) setNewest(daysAhead(viewDay));
  if (viewIndex >= count - EDGE_DAYS) setCount(viewIndex + PAGE_DAYS);

  const [activeIndex, setActiveIndex] = useState(viewIndex);
  const activeRef = useRef(viewIndex);
  const newestRef = useRef(newest);

  const dayAt = useCallback(
    (index) => formatDateForAPI(subDays(parseAPIDate(newestRef.current), index)),
    [],
  );

  const activate = useCallback((index) => {
    activeRef.current = index;
    setActiveIndex(index);
  }, []);

  const report = useCallback((index) => {
    const day = dayAt(index);
    reportedRef.current.add(day);
    setViewDate(parseAPIDate(day));
  }, [dayAt, setViewDate]);

  const handleScroll = useCallback(() => {
    const el = scrollerRef.current;
    if (!el?.clientHeight) return;
    const index = Math.round(el.scrollTop / el.clientHeight);

    if (index !== activeRef.current) {
      activate(index);
      if (targetRef.current === null) report(index);
    }

    clearTimeout(settleTimerRef.current);
    settleTimerRef.current = setTimeout(() => {
      const interrupted = targetRef.current !== null && targetRef.current !== dayAt(activeRef.current);
      targetRef.current = null;
      reportedRef.current.clear();
      if (interrupted) report(activeRef.current);
    }, SETTLE_MS);
  }, [activate, dayAt, report]);

  useEffect(() => () => clearTimeout(settleTimerRef.current), []);

  // Flechas, «Hoy» y calendario: ir al día elegido. También reubica si se agregaron días arriba.
  useLayoutEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const added = differenceInCalendarDays(parseAPIDate(newest), parseAPIDate(newestRef.current));
    newestRef.current = newest;
    if (added > 0) {
      activate(activeRef.current + added);
      el.scrollTo({ top: activeRef.current * el.clientHeight, behavior: 'instant' });
    }

    if (reportedRef.current.has(viewDay)) return;
    if (viewIndex === activeRef.current && targetRef.current === null) return;
    const isNeighbour = Math.abs(viewIndex - activeRef.current) === 1;
    targetRef.current = viewDay;
    // Montar el destino antes de moverse, para no pasar por una pantalla vacía
    setActiveIndex(viewIndex);
    el.scrollTo({
      top: viewIndex * el.clientHeight,
      behavior: isNeighbour ? 'smooth' : 'instant',
    });
  }, [activate, newest, viewDay, viewIndex]);

  // Al rotar o cambiar el alto de la pantalla, seguir en el mismo día
  useLayoutEffect(() => {
    const el = scrollerRef.current;
    const align = () => el.scrollTo({ top: activeRef.current * el.clientHeight, behavior: 'instant' });
    align();
    const observer = new ResizeObserver(align);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const releaseTarget = useCallback(() => { targetRef.current = null; }, []);

  return (
    <Box
      ref={scrollerRef}
      onScroll={handleScroll}
      onTouchStart={releaseTarget}
      onWheel={releaseTarget}
      data-rutina-feed
      sx={feedSx}
    >
      {Array.from({ length: count }, (_, index) => {
        const day = formatDateForAPI(addDays(newestDate, -index));
        return (
          <Box key={day} component="section" aria-label={day} sx={daySx}>
            {Math.abs(index - activeIndex) <= 1 && <RutinaFeedDay day={day} />}
          </Box>
        );
      })}
    </Box>
  );
}
