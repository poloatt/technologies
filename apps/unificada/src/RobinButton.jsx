import React, { useEffect, useRef, useState } from 'react';
import { Box, ButtonBase, IconButton, Typography } from '@mui/material';
import { CloseOutlined, GraphicEq } from '@mui/icons-material';
import { SPACING } from '@shared/config/uiConstants';
import useResponsive from '@shared/hooks/useResponsive';

const MENU_HEIGHT = `calc(${SPACING.bottomNavigationHeight}px + env(safe-area-inset-bottom, 0px))`;
/** Por encima del footer (1200) y por debajo de las ventanas (1300). */
const Z_INDEX = 1210;
const BARS = 28;

/** Alto y ritmo de cada barra: más altas al centro, sin repetirse a la vista. */
const bars = Array.from({ length: BARS }, (_, i) => {
  const center = Math.sin((Math.PI * (i + 0.5)) / BARS);
  return {
    height: 8 + center * 24 + ((i * 7) % 5),
    duration: 0.7 + ((i * 37) % 50) / 100,
    delay: -((i * 53) % 90) / 100,
  };
});

function AudioWaves() {
  return (
    <Box aria-hidden sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '3px', height: 36 }}>
      {bars.map(({ height, duration, delay }, i) => (
        <Box
          key={i}
          sx={{
            width: 3,
            height,
            borderRadius: 2,
            bgcolor: 'primary.main',
            animation: `robin-wave ${duration}s ease-in-out ${delay}s infinite alternate`,
            '@keyframes robin-wave': { from: { transform: 'scaleY(0.2)' }, to: { transform: 'scaleY(1)' } },
            '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
          }}
        />
      ))}
    </Box>
  );
}

/**
 * Botón de Robin a la derecha del footer. Al tocarlo, un recuadro con ondas reemplaza al menú.
 * Por ahora es solo visual: no usa el micrófono ni llama a Robin.
 */
export default function RobinButton() {
  const { isMobileOrTablet } = useResponsive();
  const [listening, setListening] = useState(false);
  const buttonRef = useRef(null);

  const close = () => {
    setListening(false);
    // El botón vuelve a mostrarse después de este render
    setTimeout(() => buttonRef.current?.focus());
  };

  useEffect(() => {
    if (!listening) return undefined;
    const onKeyDown = (event) => { if (event.key === 'Escape') close(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [listening]);

  if (!isMobileOrTablet) return null;

  if (!listening) {
    return (
      <ButtonBase
        ref={buttonRef}
        aria-label="Hablar con Robin"
        onClick={() => setListening(true)}
        sx={{
          position: 'fixed',
          right: 16,
          bottom: `calc(${SPACING.bottomNavigationHeight - 50}px + env(safe-area-inset-bottom, 0px))`,
          width: 44,
          height: 44,
          borderRadius: '50%',
          border: '1px solid',
          borderColor: 'text.secondary',
          bgcolor: 'background.default',
          color: 'primary.main',
          zIndex: Z_INDEX,
          '&:hover': { bgcolor: 'action.hover' },
          '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
        }}
      >
        <GraphicEq fontSize="small" />
      </ButtonBase>
    );
  }

  return (
    <Box
      sx={{
        position: 'fixed',
        left: 0,
        right: 0,
        bottom: 0,
        height: MENU_HEIGHT,
        px: 1.5,
        pt: 0.75,
        pb: 'calc(6px + env(safe-area-inset-bottom, 0px))',
        bgcolor: 'background.default',
        borderTop: '1px solid',
        borderColor: 'divider',
        zIndex: Z_INDEX,
      }}
    >
      <Box
        sx={{
          position: 'relative',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 0.5,
          borderRadius: 1,
          bgcolor: 'action.hover',
        }}
      >
        <AudioWaves />
        <Typography role="status" variant="caption" color="text.secondary">
          Robin está escuchando
        </Typography>
        <IconButton
          autoFocus
          size="small"
          aria-label="Cerrar Robin"
          onClick={close}
          sx={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', color: 'text.secondary' }}
        >
          <CloseOutlined fontSize="small" />
        </IconButton>
      </Box>
    </Box>
  );
}
