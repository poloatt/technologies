import React, { useMemo } from 'react';
import { Box } from '@mui/material';
import { ALL_DAY_MAX_VISIBLE, calendarScrollAreaSx } from '@shared/utils/calendar/calendarLayout';
import { eventBelongsInAllDayLane, splitEventsByDay } from '@shared/utils/calendar/agendaCalendarUtils';
import AgendaTimeGrid from './AgendaTimeGrid';
import AgendaCalendarDateHeader from './AgendaCalendarDateHeader';
import AgendaCalendarContextBar from './AgendaCalendarContextBar';
import AgendaAllDayLane from './AgendaAllDayLane';
import { useAgendaSwipeNavigate } from './useAgendaSwipeNavigate';
import CalendarDndContext from './dnd/CalendarDndContext';

export default function AgendaDayView({
  date,
  events = [],
  onEventClick,
  onToggleComplete,
  onSlotClick,
  onEventMove,
  showRutinaStrip = true,
  viewMode = 'day',
}) {
  const swipeRef = useAgendaSwipeNavigate(viewMode);
  const dndEnabled = Boolean(onEventMove);

  const dayEvents = useMemo(() => splitEventsByDay(events, date), [events, date]);
  const allDayEvents = dayEvents.filter((ev) => eventBelongsInAllDayLane(ev));
  const timedEvents = dayEvents.filter((ev) => !eventBelongsInAllDayLane(ev));
  const showAllDayLane = dndEnabled || allDayEvents.length > 0;

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <Box
        sx={{
          flexShrink: 0,
          borderBottom: 1,
          borderColor: 'divider',
          bgcolor: 'background.default',
        }}
      >
        <AgendaCalendarDateHeader date={date} viewMode={viewMode} />
      </Box>

      {showRutinaStrip && (
        <AgendaCalendarContextBar targetDate={date} />
      )}

      <CalendarDndContext
        onEventMove={onEventMove}
        enabled={dndEnabled}
        axisLock="none"
      >
        {showAllDayLane && (
          <Box
            sx={{
              flexShrink: 0,
              borderBottom: 1,
              borderColor: 'divider',
              bgcolor: 'background.default',
            }}
          >
            <AgendaAllDayLane
              day={date}
              events={allDayEvents}
              maxVisible={ALL_DAY_MAX_VISIBLE}
              onEventClick={onEventClick}
              onToggleComplete={onToggleComplete}
              compact
              dndEnabled={dndEnabled}
            />
          </Box>
        )}

        <Box
          ref={swipeRef}
          sx={{
            ...calendarScrollAreaSx,
            touchAction: 'pan-y',
            WebkitOverflowScrolling: 'touch',
            flex: 1,
            minHeight: 0,
            // Evita que el flex móvil estire la grilla y desalineé pills/eventos
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'stretch',
          }}
        >
          <AgendaTimeGrid
            day={date}
            timedEvents={timedEvents}
            onSlotClick={onSlotClick}
            onEventClick={onEventClick}
            onToggleComplete={onToggleComplete}
            dndEnabled={dndEnabled}
          />
        </Box>
      </CalendarDndContext>
    </Box>
  );
}
