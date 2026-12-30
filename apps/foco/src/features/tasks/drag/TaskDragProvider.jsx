import React, {
  createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState,
} from 'react';
import { createPortal } from 'react-dom';
import {
  DndContext, MouseSensor, TouchSensor, useSensor, useSensors,
} from '@dnd-kit/core';
import { getEventCoordinates } from '@dnd-kit/utilities';
import { Box, Typography } from '@mui/material';
import { useSnackbar } from 'notistack';
import { useValuesVisibility } from '@shared/context/ValuesVisibilityContext';
import { FONT_SIZE } from '@shared/tipografia';
import { formatTaskWeekday } from '@shared/utils/agendaRules';
import { BACKLOG_TARGET, planTaskDrop } from '@shared/utils/taskDrop';

const CARD_WIDTH = 248;
/** La tarjeta va por encima del dedo, para que no la tape. */
const CARD_LIFT = 76;
const MARGIN = 8;
/** Mantener presionado y soltar casi en el mismo lugar no mueve nada. */
const MIN_MOVE = 12;

const TaskDragContext = createContext(null);

/** Lo que se está arrastrando: { tarea, from, point }, o null. `point.current` sigue al puntero. */
export const useTaskDrag = () => useContext(TaskDragContext);

export const hasMoved = ({ x, y, startX, startY }) => Math.hypot(x - startX, y - startY) >= MIN_MOVE;

/** La sección que está a la vista bajo el puntero; las recortadas por el deslizamiento no cuentan. */
const zoneUnderPointer = ({ pointerCoordinates, droppableContainers }) => {
  if (!pointerCoordinates) return [];
  const element = document.elementFromPoint(pointerCoordinates.x, pointerCoordinates.y);
  return element
    ? droppableContainers.filter(({ node }) => node.current?.contains(element)).map(({ id }) => ({ id }))
    : [];
};

/** «Mañana · Jue 31 Dic · 18:00» */
const describeDrop = ({ label, key }, { day, schedule, note }) => [
  label,
  day && key !== 'dia' ? formatTaskWeekday(day, { withMonth: true }) : null,
  schedule,
  note,
].filter(Boolean).join(' · ');

const announcements = {
  onDragStart: () => 'Moviendo. Suelta en otra sección; Escape cancela.',
  onDragOver: ({ over }) => over?.data.current?.label,
  onDragEnd: () => undefined,
  onDragCancel: () => 'Movimiento cancelado',
};

function DragCard({ cardRef, tarea, target, plan }) {
  const { maskText, showValues } = useValuesVisibility();
  const text = plan?.error
    || (plan && describeDrop(target, plan))
    || (target ? 'Ya está aquí' : 'Suelta en otra sección');
  return createPortal(
    <Box
      ref={cardRef}
      aria-hidden
      sx={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: CARD_WIDTH,
        boxSizing: 'border-box',
        px: 1.5,
        py: 1,
        pointerEvents: 'none',
        zIndex: 'tooltip',
        bgcolor: 'background.paper',
        border: 1,
        borderColor: plan?.changes ? 'primary.main' : 'divider',
        borderRadius: 1,
        boxShadow: 8,
      }}
    >
      <Typography noWrap sx={{ fontSize: FONT_SIZE.base, fontWeight: 500 }}>
        {showValues ? tarea.titulo : maskText(tarea.titulo)}
      </Typography>
      <Typography noWrap sx={{ fontSize: FONT_SIZE.sm, color: plan?.error ? 'warning.main' : 'text.secondary' }}>
        {text}
      </Typography>
    </Box>,
    document.body,
  );
}

/**
 * Arrastrar tareas y eventos entre Backlog, el día y «Luego»: manteniendo presionado con el dedo,
 * o directamente con el ratón. `onMove(tarea, changes, descripcion)` guarda el cambio.
 */
export default function TaskDragProvider({ onMove, children }) {
  const { enqueueSnackbar } = useSnackbar();
  const [active, setActive] = useState(null);
  const [target, setTarget] = useState(null);
  const point = useRef(null);
  const cardRef = useRef(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 300, tolerance: 8 } }),
  );

  const placeCard = useCallback(() => {
    const card = cardRef.current;
    if (!card || !point.current) return;
    const { x, y } = point.current;
    const left = Math.max(MARGIN, Math.min(x - CARD_WIDTH / 2, window.innerWidth - CARD_WIDTH - MARGIN));
    card.style.transform = `translate(${left}px, ${Math.max(MARGIN, y - CARD_LIFT)}px)`;
  }, []);

  useLayoutEffect(() => { if (active) placeCard(); }, [active, placeCard]);

  // El desplazamiento que informa dnd-kit incluye el de los paneles: el puntero se lee directo
  useEffect(() => {
    if (!active) return undefined;
    const follow = (event) => {
      const at = getEventCoordinates(event);
      if (!at) return;
      Object.assign(point.current, at);
      placeCard();
    };
    const type = active.byTouch ? 'touchmove' : 'mousemove';
    window.addEventListener(type, follow, { capture: true, passive: true });
    return () => window.removeEventListener(type, follow, { capture: true });
  }, [active, placeCard]);

  const plan = useMemo(
    () => (active && target ? planTaskDrop(active.tarea, target) : null),
    [active, target],
  );

  const reset = () => {
    setActive(null);
    setTarget(null);
  };

  const handleStart = ({ active: { data }, activatorEvent }) => {
    const { x, y } = getEventCoordinates(activatorEvent);
    point.current = { x, y, startX: x, startY: y };
    const byTouch = activatorEvent.type.startsWith('touch');
    setActive({ ...data.current, point, byTouch });
    if (byTouch) navigator.vibrate?.(10);
  };

  const handleEnd = ({ over }) => {
    const zone = over?.data.current;
    const { tarea } = active || {};
    reset();
    if (!tarea || !zone || !hasMoved(point.current)) return;
    const drop = planTaskDrop(tarea, zone);
    if (drop?.error) enqueueSnackbar(drop.error, { variant: 'info' });
    else if (drop) {
      const where = describeDrop(zone, drop);
      onMove(tarea, drop.changes, zone.key === BACKLOG_TARGET ? 'Enviada al backlog' : `Movida a ${where}`);
    }
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={zoneUnderPointer}
      autoScroll={false}
      accessibility={{ announcements }}
      onDragStart={handleStart}
      onDragOver={({ over }) => setTarget(over?.data.current || null)}
      onDragCancel={reset}
      onDragEnd={handleEnd}
    >
      <TaskDragContext.Provider value={active}>
        {children}
        {active ? <DragCard cardRef={cardRef} tarea={active.tarea} target={target} plan={plan} /> : null}
      </TaskDragContext.Provider>
    </DndContext>
  );
}
