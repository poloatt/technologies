import React, { useState, useEffect } from 'react';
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

/**
 * Fila de tarea reutilizable (lista, objetivos, archivo).
 * Mobile y desktop comparten el mismo componente; el padding/tipografía responde a `isMobile`.
 * `showDelay`: días de atraso en lugar de la fecha.
 * `onToggleComplete`: el icono de estado pasa a ser el botón que la completa o la reabre.
 * Los eventos de Google Calendar solo se abren: ni acciones ni selección.
 * Click: abrir detalle. Click derecho (desktop) / long-press (móvil-tablet): listón de acciones.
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
  const [longPressTimer, setLongPressTimer] = useState(null);
  const [isLongPressing, setIsLongPressing] = useState(false);
  const [longPressActivated, setLongPressActivated] = useState(false);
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

  useEffect(() => () => {
    if (longPressTimer) clearTimeout(longPressTimer);
  }, [longPressTimer]);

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

  const openActionsFromEvent = (event) => {
    if (typeof onOpenActions !== 'function') return;
    onOpenActions(tarea, event.currentTarget);
  };

  const clearLongPress = () => {
    if (longPressTimer) {
      clearTimeout(longPressTimer);
      setLongPressTimer(null);
    }
    setIsLongPressing(false);
    setLongPressActivated(false);
  };

  const handleTouchStart = (event) => {
    if (readOnly || !isMobileOrTablet || hasSelections) return;
    setIsLongPressing(true);
    setLongPressActivated(false);
    const target = event.currentTarget;
    const timer = setTimeout(() => {
      setLongPressActivated(true);
      if (typeof onOpenActions === 'function') {
        onOpenActions(tarea, target);
      } else {
        onSelectTarea?.(taskId);
      }
    }, 350);
    setLongPressTimer(timer);
  };

  const handleContextMenu = (event) => {
    if (readOnly || typeof onOpenActions !== 'function') return;
    event.preventDefault();
    event.stopPropagation();
    clearLongPress();
    openActionsFromEvent(event);
  };

  const handleRowClick = (e) => {
    if (e.target.closest('.MuiCheckbox-root')) return;

    if (isMultiSelectMode || hasSelections) {
      e.stopPropagation();
      if (!readOnly) onSelectTarea?.(taskId);
      return;
    }
    if (longPressActivated || isLongPressing || longPressTimer) {
      e.stopPropagation();
      return;
    }
    onToggleOpen?.(taskId);
  };

  const selectionAccent = theme.palette.info.main;
  const { hoverBg, layoutDividerColor, surfaceBg } = getTaskSurfaceTokens(theme);
  const cellPad = getTaskRowCellPadding(isMobile);

  return (
    <TableRow
      sx={getTaskRowSx({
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
      })}
      onClick={handleRowClick}
      onContextMenu={handleContextMenu}
      onTouchStart={handleTouchStart}
      onTouchEnd={clearLongPress}
      onTouchCancel={clearLongPress}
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
