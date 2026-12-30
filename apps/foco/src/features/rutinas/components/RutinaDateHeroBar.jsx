import React from 'react';
import { Box, Button, ButtonBase, LinearProgress, Tooltip } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import CalendarDateHeroContent, {
  RutinaCompletionPctChip,
  getRutinaProgressBarSx,
} from '@shared/components/calendar/CalendarDateHeroContent';
import CalendarDatePickerPopover from '../../agenda/CalendarDatePickerPopover';
import { useRutinaDateNav } from '../hooks/useRutinaDateNav';

/**
 * Encabezado de fecha: día, progreso y calendario al tocar la fecha.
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

  const progress = Math.min(100, Math.max(0, completionPercentage || 0));
  const isDayComplete = progress === 100 && totalCount > 0;

  return (
    <Box sx={{ width: '100%', flexShrink: 0, pt: 1 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minHeight: 36 }}>
        <Tooltip title="Elegir fecha">
          <ButtonBase
            onClick={handleDateClick}
            aria-label="Elegir fecha"
            sx={{ textAlign: 'left', minWidth: 0, '&:hover': { bgcolor: 'action.hover' } }}
          >
            <CalendarDateHeroContent date={currentDate} variant="rutina" />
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
              label={loading ? '—' : `${progress}%`}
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
