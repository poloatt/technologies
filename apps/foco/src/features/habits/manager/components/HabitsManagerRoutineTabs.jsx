import React, { useCallback, useMemo } from 'react';
import { Tab, Tabs, TabScrollButton, useTheme } from '@mui/material';
import { FONT_SIZE } from '@shared/tipografia';

/**
 * Flecha de las pestañas: además de desplazar la barra, selecciona
 * la rutina anterior/siguiente. Si no hay vecino, mantiene el scroll por
 * defecto de MUI.
 */
function RoutineScrollButton({ onStep, onClick, direction, ...other }) {
  const theme = useTheme();
  const isRtl = theme.direction === 'rtl';

  const handleClick = (event) => {
    const delta = (direction === 'left' ? -1 : 1) * (isRtl ? -1 : 1);
    if (onStep?.(delta)) return;
    onClick?.(event);
  };

  return <TabScrollButton {...other} direction={direction} onClick={handleClick} />;
}

const BASE_TABS_SX = {
  flexShrink: 0,
  bgcolor: 'background.default',
  minHeight: 40,
  borderBottom: 1,
  borderColor: 'divider',
  '& .MuiTab-root': {
    minHeight: 40,
    py: 1,
    px: 1.5,
    fontSize: FONT_SIZE.md,
    fontWeight: 600,
    textTransform: 'none',
  },
};

/** Pestañas de rutinas del gestor en móvil. `options`: [{ value, label }] */
export default function HabitsManagerRoutineTabs({ options = [], value, onChange }) {
  const step = useCallback((delta) => {
    const index = options.findIndex((option) => option.value === value);
    const next = index >= 0 ? options[index + delta] : null;
    if (!next) return false;
    onChange?.(next.value);
    return true;
  }, [options, value, onChange]);

  const tabScrollButtonProps = useMemo(() => ({ onStep: step }), [step]);

  return (
    <Tabs
      value={options.some((option) => option.value === value) ? value : false}
      onChange={(_, next) => onChange?.(next)}
      variant="scrollable"
      scrollButtons="auto"
      ScrollButtonComponent={RoutineScrollButton}
      TabScrollButtonProps={tabScrollButtonProps}
      allowScrollButtonsMobile
      sx={BASE_TABS_SX}
    >
      {options.map((option) => (
        <Tab key={option.value} label={option.label} value={option.value} />
      ))}
    </Tabs>
  );
}
