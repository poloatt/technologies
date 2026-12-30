import React, { useLayoutEffect, useRef } from 'react';
import { Box, Button, ButtonBase, LinearProgress, Tooltip } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import CalendarDateHeroContent, {
  RutinaCompletionPctChip,
  getRutinaProgressBarSx,
} from '@shared/components/calendar/CalendarDateHeroContent';
import CalendarDatePickerPopover from '../../agenda/CalendarDatePickerPopover';
import { useRutinaDateNav } from '../hooks/useRutinaDateNav';

const ENTER_PX = 10;

/** Al cambiar de día entran la fecha y el porcentaje, por el lado hacia el que se avanza. */
function useDayEnter(date) {
  const dateRef = useRef(null);
  const progressRef = useRef(null);
  const day = new Date(date).setHours(0, 0, 0, 0);
  const previousDayRef = useRef(day);

  useLayoutEffect(() => {
    const previous = previousDayRef.current;
    previousDayRef.current = day;
    if (previous === day || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const from = day > previous ? -ENTER_PX : ENTER_PX;
    [dateRef.current, progressRef.current].forEach((element) => element?.animate(
      [{ transform: `translateY(${from}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
      { duration: 240, easing: 'ease-out' },
    ));
  }, [day]);

  return { dateRef, progressRef };
}

/**
 * Encabezado de fecha: día, progreso y calendario al tocar la fecha.
 * El encabezado queda fijo: al cambiar de día solo se animan la fecha y el progreso.
 * Los días se recorren deslizando el feed; «Volver a hoy» solo aparece en otro día.
 */
export default function RutinaDateHeroBar() {
  const theme = useTheme();
  const {
    currentDate,
    viewingToday,
    loading,
    completionPercentage,
    completionTooltip,
    totalCount,
    goToToday,
    handleDateClick,
    datePickerOpen,
    datePickerAnchor,
    handleDatePickerClose,
    handleDateChange,
  } = useRutinaDateNav();

  const { dateRef, progressRef } = useDayEnter(currentDate);
  const progress = Math.min(100, Math.max(0, completionPercentage || 0));
  const isDayComplete = progress === 100 && totalCount > 0;

  return (
    <Box sx={{ width: '100%', flexShrink: 0, pt: 1 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minHeight: 36 }}>
        <Tooltip title="Elegir fecha">
          <ButtonBase
            onClick={handleDateClick}
            aria-label="Elegir fecha"
            sx={{ textAlign: 'left', minWidth: 0, overflow: 'hidden', '&:hover': { bgcolor: 'action.hover' } }}
          >
            <Box ref={dateRef} component="span" sx={{ display: 'block', minWidth: 0 }}>
              <CalendarDateHeroContent date={currentDate} variant="rutina" />
            </Box>
          </ButtonBase>
        </Tooltip>
        <Box sx={{ flex: 1 }} />
        {!viewingToday ? (
          <Button
            size="small"
            variant="text"
            onClick={goToToday}
            sx={{ textTransform: 'none', color: 'text.secondary', flexShrink: 0 }}
          >
            Volver a hoy
          </Button>
        ) : null}
        <Tooltip title={completionTooltip}>
          <Box component="span" sx={{ display: 'inline-flex', flexShrink: 0 }}>
            <RutinaCompletionPctChip
              label={(
                <Box ref={progressRef} component="span" sx={{ display: 'inline-block' }}>
                  {loading ? '—' : `${progress}%`}
                </Box>
              )}
              subtle
              completed={isDayComplete}
            />
          </Box>
        </Tooltip>
      </Box>
      <LinearProgress
        variant="determinate"
        value={progress}
        aria-label="Progreso de completitud de la rutina"
        sx={getRutinaProgressBarSx(theme, { completed: isDayComplete })}
      />
      <CalendarDatePickerPopover
        open={datePickerOpen}
        anchorEl={datePickerAnchor}
        onClose={handleDatePickerClose}
        value={currentDate}
        onChange={handleDateChange}
      />
    </Box>
  );
}
