import React, { useLayoutEffect, useRef, useState } from 'react';
import { Box, ButtonBase } from '@mui/material';

const PANEL_GAP = 2;

/**
 * Paneles uno al lado del otro: se pasa deslizando en horizontal o tocando los puntos.
 * El desplazamiento es el nativo, así que convive con el gesto vertical de cambiar de día.
 * `panels`: [{ key, label, content }]. `initialKey`: el que se ve al abrir; por defecto, el primero.
 */
export default function SwipePanels({ panels, initialKey }) {
  const trackRef = useRef(null);
  const [active, setActive] = useState(() => Math.max(0, panels.findIndex(({ key }) => key === initialKey)));
  const activeRef = useRef(active);
  activeRef.current = active;

  // Antes de pintar, y cada vez que cambia el ancho: el panel activo sigue a la vista
  useLayoutEffect(() => {
    const track = trackRef.current;
    let width = 0;
    const align = () => {
      if (track.clientWidth === width) return;
      width = track.clientWidth;
      track.scrollLeft = track.children[activeRef.current]?.offsetLeft - track.children[0].offsetLeft;
    };
    align();
    const observer = new ResizeObserver(align);
    observer.observe(track);
    return () => observer.disconnect();
  }, []);

  const handleScroll = ({ currentTarget: track }) => {
    const step = (track.scrollWidth - track.clientWidth) / (panels.length - 1);
    if (step > 0) setActive(Math.round(track.scrollLeft / step));
  };

  const goTo = (index) => {
    const track = trackRef.current;
    const step = (track.scrollWidth - track.clientWidth) / (panels.length - 1);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    track.scrollTo({ left: step * index, behavior: reduced ? 'auto' : 'smooth' });
  };

  return (
    <Box sx={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <Box
        ref={trackRef}
        onScroll={handleScroll}
        sx={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          gap: PANEL_GAP,
          overflowX: 'auto',
          overflowY: 'hidden',
          scrollSnapType: 'x mandatory',
          overscrollBehaviorX: 'contain',
          scrollbarWidth: 'none',
          '&::-webkit-scrollbar': { display: 'none' },
        }}
      >
        {panels.map(({ key, label, content }) => (
          <Box
            key={key}
            role="group"
            aria-label={label}
            sx={{
              flex: '0 0 100%',
              minWidth: 0,
              display: 'flex',
              flexDirection: 'column',
              scrollSnapAlign: 'start',
              scrollSnapStop: 'always',
            }}
          >
            {content}
          </Box>
        ))}
      </Box>
      <Box sx={{ flexShrink: 0, display: 'flex', justifyContent: 'center' }}>
        {panels.map(({ key, label }, index) => (
          <ButtonBase
            key={key}
            onClick={() => goTo(index)}
            aria-label={label}
            title={label}
            aria-current={index === active}
            sx={{ width: 28, height: 24, minWidth: 0, minHeight: 0 }}
          >
            <Box
              sx={{
                width: index === active ? 16 : 6,
                height: 6,
                borderRadius: 3,
                bgcolor: index === active ? 'text.primary' : 'text.disabled',
                transition: 'width 0.2s ease, background-color 0.2s ease',
              }}
            />
          </ButtonBase>
        ))}
      </Box>
    </Box>
  );
}
