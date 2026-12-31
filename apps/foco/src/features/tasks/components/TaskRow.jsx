import React, { useId, useState, useEffect, useRef } from 'react';
import {
  TableRow,
  TableCell,
  Box,
  Typography,
  Checkbox,
  Chip,
} from '@mui/material';
import { useResponsive } from '@shared/hooks/index.js';
import { useValuesVisibility } from '@shared/context/ValuesVisibilityContext.jsx';
import {
  formatTaskCompletion,
  formatTaskDelay,
  getTaskRowScheduleLines,
  isGoogleCalendarEvent,
  isTaskCancelled,
  isTaskCompleted,
} from '@shared/utils/agendaRules.js';
import {
  getTaskSurfaceTokens,
  getTaskRowSx,
  getTaskRowTitleSx,
  getTaskRowScheduleSx,
  getTaskRowObjetivoChipSx,
  getTaskRowCellPadding,
} from '@shared/styles/taskListStyles.js';
import { TaskRecurrenceDates, TaskRecurrenceLabel } from './TaskRecurrence.jsx';
import TaskStatusIcon from './TaskStatusIcon.jsx';
import { PLANNED_TURN_COPY } from '@shared/copy/agendaTerminology.js';
import { formatRecurringSchedule, isPlannedTurn } from '@shared/utils/recurringTurns.js';
import { ensureTaskListAnimations } from './taskListAnimations.js';
import { FONT_SIZE } from '@shared/tipografia/index.js';

ensureTaskListAnimations();

/** Un toque más largo que esto es mantener presionado: no abre nada, sirve para arrastrar. */
const LONG_PRESS_MS = 400;

/**
 * Fila de tarea reutilizable (lista, objetivos, archivo).
 * Mobile y desktop comparten el mismo componente; el padding/tipografía responde a `isMobile`.
 * `showDelay`: días de atraso en lugar de la fecha.
 * `showObjetivo`: chip con el objetivo / lista en lugar de la fecha (tareas sin fecha).
 * `repeticion`: { frecuencia, siguientes, cerca } de una recurrente: va en lugar de la fecha.
 * Un turno previsto todavía no es una tarea: solo se lee.
 * `onToggleComplete`: el icono de estado pasa a ser el botón que la completa o la reabre.
 * Los eventos de Google Calendar solo se abren: ni acciones ni selección.
 * Con ratón: clic abre el detalle y clic derecho las acciones rápidas (`onOpenActions`).
 * Con el dedo, o en móvil: un toque abre las acciones rápidas; mantener presionado no abre nada.
 * Sin acciones, o si es de solo lectura, siempre abre el detalle.
 * `dragRef`, `dragListeners`, `isDragging`: los da quien permite arrastrar la fila.
 */
export function TaskRow({
  tarea,
  isArchive = false,
  showValues,
  isMultiSelectMode = false,
  selectedTareas = [],
  onSelectTarea,
  onToggleOpen,
  onOpenActions,
  onToggleComplete,
  isMobile: isMobileProp,
  floating = false,
  showDelay = false,
  showObjetivo = false,
  /** Día que ya nombra la sección: la fila no lo repite. Por defecto, hoy. */
  sectionDay,
  /** Cómo escribir el día; por defecto «06 Ene». */
  formatDay,
  repeticion,
  dragRef,
  dragListeners,
  isDragging = false,
}) {
  const [prioridadLocal, setPrioridadLocal] = useState(tarea.prioridad);
  const [showNextDates, setShowNextDates] = useState(false);
  const nextDatesId = useId();
  const touchStartRef = useRef(null);
  const [showMultiSelectHint, setShowMultiSelectHint] = useState(false);
  const { isMobile: isMobileResponsive, isMobileOrTablet, theme } = useResponsive();
  const isMobile = isMobileProp ?? isMobileResponsive;
  const { maskText } = useValuesVisibility();

  const taskId = tarea._id || tarea.id;
  const isSelected = selectedTareas.includes(taskId);
  const hasSelections = selectedTareas.length > 0;
  const cancelled = isTaskCancelled(tarea);
  const completed = !cancelled && isTaskCompleted(tarea);
  const planned = isPlannedTurn(tarea);
  const readOnly = planned || isGoogleCalendarEvent(tarea);

  useEffect(() => {
    setPrioridadLocal(tarea.prioridad);
  }, [tarea]);

  useEffect(() => {
    const handleShowMultiSelectHint = (event) => {
      const { active } = event.detail;
      setShowMultiSelectHint(active);
      if (active) {
        setTimeout(() => setShowMultiSelectHint(false), 5000);
      }
    };
    window.addEventListener('showMultiSelectHint', handleShowMultiSelectHint);
    return () => window.removeEventListener('showMultiSelectHint', handleShowMultiSelectHint);
  }, []);

  const hasActions = !readOnly && typeof onOpenActions === 'function';
  const openActions = (e) => onOpenActions(tarea, e.currentTarget, { top: e.clientY, left: e.clientX });

  const handleRowClick = (e) => {
    const touchStart = touchStartRef.current;
    touchStartRef.current = null;
    if (planned) return;
    if (e.target.closest('.MuiCheckbox-root')) return;
    if (touchStart && e.timeStamp - touchStart > LONG_PRESS_MS) return;

    if (isMultiSelectMode || hasSelections) {
      e.stopPropagation();
      if (!readOnly) onSelectTarea?.(taskId);
      return;
    }
    if ((isMobile || touchStart) && hasActions) {
      openActions(e);
      return;
    }
    onToggleOpen?.(taskId);
  };

  const handleContextMenu = (e) => {
    if (!hasActions || hasSelections) return;
    e.preventDefault();
    if (isMobile || touchStartRef.current) return;
    openActions(e);
  };

  const selectionAccent = theme.palette.info.main;
  const { hoverBg, layoutDividerColor, surfaceBg } = getTaskSurfaceTokens(theme);
  const objetivoNombre = showObjetivo ? tarea.objetivo?.nombre : null;
  const cellPad = getTaskRowCellPadding(isMobile);
  const getScheduleLines = () => {
    if (completed) return [formatTaskCompletion(tarea)];
    const delay = showDelay && formatTaskDelay(tarea);
    if (delay) return [delay];
    return getTaskRowScheduleLines(tarea, { now: sectionDay, formatDay });
  };

  return (
    <TableRow
      ref={dragRef}
      data-task-dragging={isDragging || undefined}
      sx={{ ...(isMobileOrTablet ? { userSelect: 'none', WebkitTouchCallout: 'none' } : null), ...getTaskRowSx({
        theme,
        isMobile,
        selectionAccent,
        isSelected,
        hasSelections,
        showMultiSelectHint,
        surfaceBg,
        hoverBg,
        layoutDividerColor,
        floating,
      }), ...(planned ? { cursor: 'default' } : null), ...(isDragging ? { opacity: 0.35 } : null) }}
      title={planned ? PLANNED_TURN_COPY.hint : undefined}
      onClick={handleRowClick}
      onContextMenu={handleContextMenu}
      onMouseDown={dragListeners?.onMouseDown}
      onTouchStart={(e) => {
        touchStartRef.current = e.timeStamp;
        dragListeners?.onTouchStart?.(e);
      }}
    >
      {/* maxWidth 0: un título largo se recorta en vez de empujar la fecha fuera de la pantalla */}
      <TableCell sx={{ ...cellPad, width: '100%', maxWidth: 0 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minHeight: 0 }}>
          {hasSelections && !readOnly && (
            <Checkbox
              checked={isSelected}
              onChange={(e) => {
                e.stopPropagation();
                onSelectTarea?.(taskId);
              }}
              onMouseDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              size={isMobile ? 'medium' : 'small'}
              sx={{
                padding: isMobile ? 0.25 : 0.125,
                color: 'text.secondary',
                '&.Mui-checked': { color: selectionAccent },
                ...(isMobile && {
                  '& .MuiSvgIcon-root': { fontSize: '1.5rem' },
                }),
              }}
            />
          )}
          <TaskStatusIcon tarea={tarea} onToggle={planned || isMultiSelectMode || hasSelections ? undefined : onToggleComplete} />
          {prioridadLocal === 'ALTA' && !cancelled && (
            <Typography
              color="error"
              sx={{
                fontWeight: 700,
                fontSize: isMobile ? FONT_SIZE.sm : FONT_SIZE.base,
                lineHeight: 1,
              }}
            >
              !
            </Typography>
          )}
          <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
            <Typography sx={{ ...getTaskRowTitleSx(isMobile, completed, cancelled), ...(planned ? { color: 'text.secondary' } : null) }}>
              {showValues ? tarea.titulo : maskText(tarea.titulo)}
            </Typography>
            {showNextDates && repeticion?.siguientes.length > 0 ? (
              <TaskRecurrenceDates
                id={nextDatesId}
                siguientes={repeticion.siguientes}
                isMobile={isMobile}
                onOpen={hasSelections ? undefined : onToggleOpen}
              />
            ) : null}
          </Box>
        </Box>
      </TableCell>
      <TableCell align="right" sx={{ ...cellPad, width: isMobile ? 84 : 120 }}>
        {objetivoNombre ? (
          <Chip
            size="small"
            label={showValues ? objetivoNombre : maskText(objetivoNombre)}
            title={showValues ? objetivoNombre : undefined}
            sx={getTaskRowObjetivoChipSx(isMobile)}
          />
        ) : repeticion && !completed ? (
          <TaskRecurrenceLabel
            label={formatRecurringSchedule(tarea, repeticion, { now: sectionDay, formatDay, cerca: repeticion.cerca })}
            siguientes={repeticion.siguientes}
            isMobile={isMobile}
            open={showNextDates}
            onToggle={() => setShowNextDates((prev) => !prev)}
            listId={nextDatesId}
          />
        ) : (
          getScheduleLines().map((line) => (
            <Typography key={line} sx={getTaskRowScheduleSx(isMobile, cancelled)}>{line}</Typography>
          ))
        )}
      </TableCell>
    </TableRow>
  );
}

export default TaskRow;
