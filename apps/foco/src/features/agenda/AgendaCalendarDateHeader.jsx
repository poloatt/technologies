import React, { useCallback, useEffect } from 'react';
import { Box, Button, ButtonBase, IconButton, Tooltip } from '@mui/material';
import { CalendarMonthOutlined } from '@mui/icons-material';
import { startOfDay } from 'date-fns';
import { useResponsive } from '@shared/hooks';
import CalendarDateHeroContent from '@shared/components/calendar/CalendarDateHeroContent';
import { isViewingTodayInCalendar } from '@shared/utils/focoNavigationUtils';
import { formatDateForAPI, getNormalizedToday, isCalendarToday } from '@shared/utils/dateUtils';
import CalendarDatePickerPopover from './CalendarDatePickerPopover';
import AgendaCalendarNavChevrons from './AgendaCalendarNavChevrons';
import { useAgendaCalendarDatePicker } from './useAgendaCalendarDatePicker';
import { DATE_HEADER_MIN_HEIGHT } from '@shared/utils/calendar/calendarLayout';

/** Iconos de la fila de acciones del encabezado (alineados a 26px). */
const dateHeaderIconButtonSx = {
  width: 26,
  height: 26,
  minWidth: 26,
  minHeight: 26,
  p: 0.125,
  color: 'text.secondary',
  flexShrink: 0,
  '& .MuiSvgIcon-root': { fontSize: '1.1rem' },
  '&:hover': { bgcolor: 'action.hover', color: 'text.primary' },
};

const dateHeaderHoyButtonSx = {
  textTransform: 'none',
  flexShrink: 0,
  fontWeight: 600,
  minWidth: 0,
  minHeight: 26,
  height: 26,
  px: { xs: 0.5, sm: 0.75 },
  py: 0,
  lineHeight: 1,
  display: 'inline-flex',
  alignItems: 'center',
};

/** Encabezado de fecha estilo Google Calendar (Agenda). */
export default function AgendaCalendarDateHeader({ date, viewMode = 'day' }) {
  const { isMobile } = useResponsive();
  const {
    pickerAnchor,
    pickerOpen,
    openPicker,
    closePicker,
    handleDatePicked,
  } = useAgendaCalendarDatePicker();

  const normalized = startOfDay(date || getNormalizedToday());
  const viewingToday = isViewingTodayInCalendar(normalized, viewMode);
  const highlight = isCalendarToday(normalized) || viewingToday;

  const goToToday = useCallback(() => {
    window.dispatchEvent(new CustomEvent('navigate', {
      detail: {
        direction: 'today',
        date: formatDateForAPI(getNormalizedToday()),
      },
    }));
  }, []);

  const handleToggleView = useCallback(() => {
    window.dispatchEvent(new CustomEvent('agendaToggleViewMode'));
  }, []);

  useEffect(() => {
    if (!isMobile) return undefined;
    window.addEventListener('scroll', closePicker, true);
    return () => window.removeEventListener('scroll', closePicker, true);
  }, [isMobile, closePicker]);

  return (
    <Box
      sx={{
        flexShrink: 0,
        minHeight: DATE_HEADER_MIN_HEIGHT,
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        px: 0,
        py: 1,
        width: '100%',
        bgcolor: 'background.default',
        borderBottom: highlight ? 2 : 1,
        borderColor: highlight ? 'primary.main' : 'divider',
      }}
    >
      <Box
        sx={{
          position: 'relative',
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'center',
          gap: 0.5,
          width: '100%',
          minWidth: 0,
        }}
      >
        <Tooltip title={viewMode === 'week' ? 'Ver día' : 'Ver semana'}>
          <span style={{ display: 'inline-flex', flex: '0 1 auto', minWidth: 0 }}>
            <ButtonBase
              onClick={handleToggleView}
              aria-label={viewMode === 'week' ? 'Cambiar a vista diaria' : 'Cambiar a vista semanal'}
              sx={{
                borderRadius: 2,
                px: 1,
                py: 0.5,
                textAlign: 'left',
                justifyContent: 'flex-start',
                '&:hover': { bgcolor: 'action.hover' },
              }}
            >
              <CalendarDateHeroContent date={normalized} />
            </ButtonBase>
          </span>
        </Tooltip>
        {isMobile && (
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: { xs: 0.125, sm: 0.25 },
              flexShrink: 0,
              height: 26,
              minWidth: 0,
            }}
          >
            <AgendaCalendarNavChevrons viewMode={viewMode} compact />
            <Tooltip title="Elegir fecha">
              <span style={{ display: 'inline-flex' }}>
                <IconButton
                  size="small"
                  onClick={openPicker}
                  sx={dateHeaderIconButtonSx}
                  aria-label="Elegir fecha"
                >
                  <CalendarMonthOutlined fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title={viewingToday ? 'Ya estás en hoy' : 'Ir a hoy'}>
              <span style={{ display: 'inline-flex' }}>
                <Button
                  size="small"
                  variant="text"
                  onClick={goToToday}
                  disabled={viewingToday}
                  sx={{
                    ...dateHeaderHoyButtonSx,
                    color: viewingToday ? 'text.disabled' : 'text.secondary',
                    '&.Mui-disabled': { color: 'text.disabled' },
                  }}
                >
                  Hoy
                </Button>
              </span>
            </Tooltip>
          </Box>
        )}
      </Box>
      {isMobile && (
        <CalendarDatePickerPopover
          open={pickerOpen}
          anchorEl={pickerAnchor}
          onClose={closePicker}
          value={normalized}
          onChange={handleDatePicked}
        />
      )}
    </Box>
  );
}
