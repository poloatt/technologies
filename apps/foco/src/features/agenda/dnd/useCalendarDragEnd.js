import { useCallback } from 'react';
import {
  computeAllDayMove,
  computeAllDayToTimedMove,
  computeEventMove,
  parseCalendarDropTarget,
  relativeYFromDragEvent,
} from '@shared/utils/calendar/calendarDragUtils';

/**
 * onEventMove(calendarEvent, newStart, newEnd, { allDay })
 */
export function useCalendarDragEnd(onEventMove) {
  return useCallback((dragEndEvent) => {
    const { active, over, delta } = dragEndEvent;
    if (!over || !active?.data?.current?.event || !onEventMove) return;

    const dragEvent = active.data.current.event;
    const target = parseCalendarDropTarget(over.id);
    if (!target) return;

    let move = null;
    if (target.zone === 'allDay') {
      move = computeAllDayMove(target.day);
    } else if (dragEvent.allDay) {
      move = computeAllDayToTimedMove(target.day, relativeYFromDragEvent(dragEndEvent));
    } else {
      move = computeEventMove(dragEvent, target.day, delta?.y ?? 0);
    }
    if (!move) return;


    onEventMove(dragEvent, move.newStart, move.newEnd, { allDay: Boolean(move.allDay) });
  }, [onEventMove]);
}
