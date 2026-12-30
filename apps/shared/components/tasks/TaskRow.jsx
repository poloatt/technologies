import React, { useState, useEffect, useRef } from 'react';
import {
  TableRow,
  TableCell,
  Box,
  Typography,
  Checkbox,
} from '@mui/material';
import { useResponsive } from '../../hooks';
import { useValuesVisibility } from '../../context/ValuesVisibilityContext';
import {
  formatTaskCompletion,
  formatTaskDelay,
  formatTaskRowSchedule,
  isGoogleCalendarEvent,
  isTaskCompleted,
} from '../../utils/agendaRules';
import {
  getTaskSurfaceTokens,
  getTaskRowSx,
  getTaskRowTitleSx,
  getTaskRowScheduleSx,
  getTaskRowCellPadding,
} from '../../styles/taskListStyles';
import TaskStatusIcon from './TaskStatusIcon';
import { ensureTaskListAnimations } from './taskListAnimations';
import { FONT_SIZE } from '../../tipografia';

ensureTaskListAnimations();

const LONG_PRESS_MS = 350;
/** Más movimiento que esto es desplazar la lista, no mantener presionado. */
const PRESS_TOLERANCE_PX = 10;

/**
 * Fila de tarea reutilizable (lista, objetivos, archivo).
 * Mobile y desktop comparten el mismo componente; el padding/tipografía responde a `isMobile`.
 * `showDelay`: días de atraso en lugar de la fecha.
 * `onToggleComplete`: el icono de estado pasa a ser el botón que la completa o la reabre.
 * Los eventos de Google Calendar solo se abren: ni acciones ni selección.
 * Click: abrir detalle. Click derecho (desktop) / long-press (móvil-tablet): menú de acciones.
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
}) {
  const [prioridadLocal, setPrioridadLocal] = useState(tarea.prioridad);
  const pressRef = useRef({ timer: null, x: 0, y: 0, fired: false });
  const [isLongPressing, setIsLongPressing] = useState(false);
  const [showMultiSelectHint, setShowMultiSelectHint] = useState(false);
  const { isMobile: isMobileResponsive, isMobileOrTablet, theme } = useResponsive();
  const isMobile = isMobileProp ?? isMobileResponsive;
  const { maskText } = useValuesVisibility();

  const taskId = tarea._id || tarea.id;
  const isSelected = selectedTareas.includes(taskId);
  const hasSelections = selectedTareas.length > 0;
  const completed = isTaskCompleted(tarea);
  const readOnly = isGoogleCalendarEvent(tarea);

  useEffect(() => {
    setPrioridadLocal(tarea.prioridad);
  }, [tarea]);

  useEffect(() => () => clearTimeout(pressRef.current.timer), []);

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

  const cancelPress = () => {
    clearTimeout(pressRef.current.timer);
    setIsLongPressing(false);
  };

  const handleTouchStart = (event) => {
    pressRef.current.fired = false;
    if (readOnly || !isMobileOrTablet || hasSelections) return;
    const { clientX: x, clientY: y } = event.touches[0];
    const row = event.currentTarget;
    clearTimeout(pressRef.current.timer);
    setIsLongPressing(true);
    pressRef.current = {
      x,
      y,
      fired: false,
      timer: setTimeout(() => {
        pressRef.current.fired = true;
        setIsLongPressing(false);
        navigator.vibrate?.(10);
        if (typeof onOpenActions === 'function') onOpenActions(tarea, row);
        else onSelectTarea?.(taskId);
      }, LONG_PRESS_MS),
    };
  };

  const handleTouchMove = (event) => {
    const { x, y } = pressRef.current;
    const { clientX, clientY } = event.touches[0];
    if (Math.hypot(clientX - x, clientY - y) > PRESS_TOLERANCE_PX) cancelPress();
  };

  const handleTouchEnd = (event) => {
    cancelPress();
    // Sin esto, al levantar el dedo el clic abriría la tarea o cerraría el menú recién abierto
    if (pressRef.current.fired && event.cancelable) event.preventDefault();
  };

  const handleContextMenu = (event) => {
    if (readOnly || typeof onOpenActions !== 'function') return;
    event.preventDefault();
    event.stopPropagation();
    cancelPress();
    // En Android mantener presionado también dispara este evento
    if (pressRef.current.fired) return;
    onOpenActions(tarea, event.currentTarget, { top: event.clientY, left: event.clientX });
  };

  const handleRowClick = (e) => {
    if (e.target.closest('.MuiCheckbox-root')) return;

    if (isMultiSelectMode || hasSelections) {
      e.stopPropagation();
      if (!readOnly) onSelectTarea?.(taskId);
      return;
    }
    onToggleOpen?.(taskId);
  };

  const selectionAccent = theme.palette.info.main;
  const { hoverBg, layoutDividerColor, surfaceBg } = getTaskSurfaceTokens(theme);
  const cellPad = getTaskRowCellPadding(isMobile);

  return (
    <TableRow
      sx={{ ...(isMobileOrTablet ? { userSelect: 'none', WebkitTouchCallout: 'none' } : null), ...getTaskRowSx({
        theme,
        isMobile,
        selectionAccent,
        isLongPressing,
        isSelected,
        hasSelections,
        showMultiSelectHint,
        surfaceBg,
        hoverBg,
        layoutDividerColor,
        floating,
      }) }}
      onClick={handleRowClick}
      onContextMenu={handleContextMenu}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={cancelPress}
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
          <TaskStatusIcon tarea={tarea} onToggle={isMultiSelectMode || hasSelections ? undefined : onToggleComplete} />
          {prioridadLocal === 'ALTA' && (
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
          <Box sx={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center' }}>
            <Typography sx={getTaskRowTitleSx(isMobile, completed)}>
              {showValues ? tarea.titulo : maskText(tarea.titulo)}
            </Typography>
          </Box>
        </Box>
      </TableCell>
      <TableCell align="right" sx={{ ...cellPad, width: isMobile ? 84 : 120 }}>
        <Typography sx={getTaskRowScheduleSx(isMobile)}>
          {completed
            ? formatTaskCompletion(tarea)
            : (showDelay && formatTaskDelay(tarea)) || formatTaskRowSchedule(tarea)}
        </Typography>
      </TableCell>
    </TableRow>
  );
}

export default TaskRow;
