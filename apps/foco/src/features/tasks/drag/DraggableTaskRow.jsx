import React from 'react';
import { useDraggable } from '@dnd-kit/core';
import TaskRow from '@shared/components/tasks/TaskRow';
import { canDragTask } from '@shared/utils/taskDrop';

/** Fila que se puede llevar a otra sección. `dragFrom`: la sección en la que está. */
export default function DraggableTaskRow({ dragFrom, ...props }) {
  const { tarea, isMultiSelectMode, selectedTareas } = props;
  const { setNodeRef, listeners, isDragging } = useDraggable({
    id: `${dragFrom}:${tarea._id}`,
    data: { tarea, from: dragFrom },
    disabled: isMultiSelectMode || selectedTareas?.length > 0 || !canDragTask(tarea),
  });
  return <TaskRow {...props} dragRef={setNodeRef} dragListeners={listeners} isDragging={isDragging} />;
}
