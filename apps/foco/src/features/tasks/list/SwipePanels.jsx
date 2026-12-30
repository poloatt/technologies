import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Box, ButtonBase } from '@mui/material';
import { hasMoved, useTaskDrag } from '../drag/TaskDragProvider';

const PANEL_GAP = 8;
/** Margen a cada lado del panel activo: descontado el espacio entre paneles, es lo que asoma el vecino. */
const PEEK = 24;
/** Arrastrando una tarea, quedarse en el borde pasa al panel de ese lado. */
const EDGE_PX = 36;
const EDGE_WAIT_MS = 400;
const EDGE_REPEAT_MS = 900;
/** Lo que suben los avisos para no tapar los puntos. */
const NOTICES_LIFT = '36px';

/**
 * Paneles uno al lado del otro: se pasa deslizando en horizontal o tocando los puntos.
 * El desplazamiento es el nativo, así que convive con el gesto vertical de cambiar de día.
 * `panels`: [{ key, label, content }]. `initialKey`: el que se ve al abrir; por defecto, el primero.
 * `peek`: los paneles vecinos asoman por los costados. Para eso ocupa todo el ancho de la pantalla, sobre el margen de la página.
 */
export default function SwipePanels({ panels, initialKey, peek = false }) {
  const trackRef = useRef(null);
  const [active, setActive] = useState(() => Math.max(0, panels.findIndex(({ key }) => key === initialKey)));
  const activeRef = useRef(active);
  activeRef.current = active;
  const count = panels.length;
  const drag = useTaskDrag();

  const getStep = useCallback(
    (track) => (track.scrollWidth - track.clientWidth) / (count - 1),
    [count],
  );

  // Antes de pintar, y cada vez que cambia el ancho: el panel activo sigue a la vista
  useLayoutEffect(() => {
    const track = trackRef.current;
    let width = 0;
    const align = () => {
      if (track.clientWidth === width) return;
      width = track.clientWidth;
      track.scrollLeft = getStep(track) * activeRef.current;
    };
    align();
    const observer = new ResizeObserver(align);
    observer.observe(track);
    return () => observer.disconnect();
  }, [getStep]);

  useEffect(() => {
    const { style } = document.documentElement;
    style.setProperty('--notices-lift', NOTICES_LIFT);
    return () => style.removeProperty('--notices-lift');
  }, []);

  const handleScroll = ({ currentTarget: track }) => {
    const step = getStep(track);
    if (step > 0) setActive(Math.round(track.scrollLeft / step));
  };

  const goTo = useCallback((index) => {
    const track = trackRef.current;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    track.scrollTo({ left: getStep(track) * index, behavior: reduced ? 'auto' : 'smooth' });
  }, [getStep]);

  // Con el dedo quieto en el borde no hay eventos: se mira cada tanto dónde está
  useEffect(() => {
    if (!drag) return undefined;
    let side = 0;
    let turnAt = 0;
    const timer = setInterval(() => {
      const { x, y } = drag.point.current;
      const { left, right, top, bottom } = trackRef.current.getBoundingClientRect();
      const inside = x >= left && x <= right && y >= top && y <= bottom && hasMoved(drag.point.current);
      const now = performance.now();
      const next = inside ? Number(x > right - EDGE_PX) - Number(x < left + EDGE_PX) : 0;
      if (next !== side) {
        side = next;
        turnAt = now + EDGE_WAIT_MS;
      }
      const index = activeRef.current + side;
      if (!side || now < turnAt || index < 0 || index >= count) return;
      goTo(index);
      turnAt = now + EDGE_REPEAT_MS;
    }, 60);
    return () => clearInterval(timer);
  }, [drag, count, goTo]);

  return (
    <Box sx={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <Box
        ref={trackRef}
        onScroll={handleScroll}
        sx={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          gap: `${PANEL_GAP}px`,
          ...(peek ? { mx: -1, px: 1 } : null),
          overflowX: 'auto',
          overflowY: 'hidden',
          scrollSnapType: 'x mandatory',
          overscrollBehaviorX: 'contain',
          scrollbarWidth: 'none',
          '&::-webkit-scrollbar': { display: 'none' },
        }}
      >
        {panels.map(({ key, label, content }, index) => {
          const aside = peek && index !== active;
          return (
            <Box
              key={key}
              role="group"
              aria-label={label}
              // Lo que asoma lleva a su panel; no abre la tarea que quedó debajo del dedo
              onClickCapture={aside ? (event) => {
                event.stopPropagation();
                event.preventDefault();
                goTo(index);
              } : undefined}
              sx={{
                // El ancho se mide sin el margen de la página, que el carril ya descontó
                flex: peek ? `0 0 calc(100% + 16px - ${PEEK * 2}px)` : '0 0 100%',
                minWidth: 0,
                display: 'flex',
                flexDirection: 'column',
                scrollSnapAlign: peek ? 'center' : 'start',
                scrollSnapStop: 'always',
              }}
            >
              {content}
            </Box>
          );
        })}
      </Box>
      <Box sx={{ flexShrink: 0, display: 'flex', justifyContent: 'center' }}>
        {panels.map(({ key, label }, index) => {
          const current = index === active;
          return (
            <ButtonBase
              key={key}
              onClick={() => goTo(index)}
              aria-label={label}
              title={label}
              aria-current={current}
              sx={{ width: 28, height: 24, minWidth: 0, minHeight: 0 }}
            >
              <Box
                sx={{
                  width: current ? 16 : 6,
                  height: 6,
                  borderRadius: 3,
                  bgcolor: current ? 'text.primary' : 'text.disabled',
                  transition: 'width 0.2s ease, background-color 0.2s ease',
                }}
              />
            </ButtonBase>
          );
        })}
      </Box>
    </Box>
  );
}
