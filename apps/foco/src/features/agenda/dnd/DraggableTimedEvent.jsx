import React, { useCallback } from 'react';
import { useDraggable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import TaskEventBlock from '@shared/components/tasks/TaskEventBlock';
import {
  getEventDragId,
  isCalendarTaskDraggable,
} from '@shared/utils/calendar/calendarDragUtils';

export default function DraggableTimedEvent({
  event,
  style,
  layer = null,
  onEventClick,
  onToggleComplete,
  dndEnabled = false,
}) {
  const disabled = !dndEnabled || event?.allDay || !isCalendarTaskDraggable(event?.task);
  const isEvento = String(event?.task?.tipo || '').toUpperCase() === 'EVENTO'
    || layer === 'evento';

  const dragId = getEventDragId(event);
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    isDragging,
  } = useDraggable({
    id: dragId,
    data: { event },
    disabled,
  });

  const suppressClickRef = React.useRef(false);
  React.useEffect(() => {
    if (isDragging) suppressClickRef.current = true;
  }, [isDragging]);

  const handleBlockClick = useCallback((task, clickEvent) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    onEventClick?.(task, clickEvent);
  }, [onEventClick]);

  // Native div: MUI Box was expanding pills (~44px vs 22px style).
  const geometryStyle = {
    position: 'absolute',
    top: style?.top ?? 0,
    left: style?.left ?? 0,
    width: style?.width ?? '100%',
    height: style?.height,
    maxHeight: style?.height,
    minHeight: 0,
    boxSizing: 'border-box',
    overflow: 'hidden',
    zIndex: isDragging ? 6 : (isEvento ? 1 : 3),
    opacity: isDragging ? 0.35 : 1,
    touchAction: disabled ? 'auto' : 'none',
    cursor: disabled ? undefined : (isDragging ? 'grabbing' : 'grab'),
    ...(transform ? { transform: CSS.Translate.toString(transform) } : null),
  };

  const setRefs = useCallback((node) => {
    setNodeRef(node);
  }, [setNodeRef]);

  return (
    <div
      ref={setRefs}
      style={geometryStyle}
      {...(disabled ? {} : { ...listeners, ...attributes })}
    >
      <TaskEventBlock
        event={event}
        timedCompact
        onClick={handleBlockClick}
        onContextMenu={onEventClick}
        onToggleComplete={onToggleComplete}
      />
    </div>
  );
}
