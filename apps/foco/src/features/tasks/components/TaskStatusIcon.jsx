import React from 'react';
import { IconButton, SvgIcon } from '@mui/material';
import CheckCircleOutlinedIcon from '@mui/icons-material/CheckCircleOutlined';
import EventOutlinedIcon from '@mui/icons-material/EventOutlined';
import ErrorOutlineOutlinedIcon from '@mui/icons-material/ErrorOutlineOutlined';
import HighlightOffOutlinedIcon from '@mui/icons-material/HighlightOffOutlined';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import { RUTINA_HABIT_ICON_GLYPH } from '@shared/styles/rutinaIconTokens.js';
import { TASK_ROW_ICON_SIZE } from '@shared/styles/taskListStyles.js';
import {
  isEventTask,
  isGoogleCalendarEvent,
  isTaskCancelled,
  isTaskCompleted,
  isTaskOverdue,
} from '@shared/utils/agendaRules.js';
import { isPlannedTurn } from '@shared/utils/recurringTurns.js';
import { THIN_LINE, thinOutline } from '@shared/utils/thinOutlineIcon.js';

// El icono de tarea es más chico que el de hábito: se compensa para que la línea mida lo mismo
const LINE = THIN_LINE * (parseFloat(RUTINA_HABIT_ICON_GLYPH.mobile) / parseFloat(TASK_ROW_ICON_SIZE.mobile));
const CompletedIcon = thinOutline(CheckCircleOutlinedIcon, LINE);
const OverdueIcon = thinOutline(ErrorOutlineOutlinedIcon, LINE);
const CancelledIcon = thinOutline(HighlightOffOutlinedIcon, LINE);
const PendingIcon = thinOutline(RadioButtonUncheckedIcon, LINE);
/** Círculo punteado: un turno que todavía no es una tarea. */
const PlannedIcon = (props) => (
  <SvgIcon {...props}>
    <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" strokeWidth={LINE} strokeDasharray="3 2.97" />
  </SvgIcon>
);
const iconSx = { fontSize: TASK_ROW_ICON_SIZE.mobile, flexShrink: 0 };

function StatusGlyph({ tarea }) {
  if (isTaskCancelled(tarea)) {
    return <CancelledIcon titleAccess="Cancelada" sx={{ ...iconSx, color: 'text.disabled' }} />;
  }
  if (isTaskCompleted(tarea)) {
    return <CompletedIcon titleAccess="Completada" sx={{ ...iconSx, color: 'success.main' }} />;
  }
  if (isPlannedTurn(tarea)) {
    return <PlannedIcon titleAccess="Previsto" sx={{ ...iconSx, color: 'text.disabled' }} />;
  }
  if (isTaskOverdue(tarea)) {
    return <OverdueIcon titleAccess="Retrasada" sx={{ ...iconSx, color: 'warning.main' }} />;
  }
  if (isEventTask(tarea)) {
    const color = tarea.googleCalendarSync?.backgroundColor || 'text.secondary';
    return <EventOutlinedIcon titleAccess="Evento" sx={{ ...iconSx, color }} />;
  }
  return <PendingIcon titleAccess="Pendiente" sx={{ ...iconSx, color: 'text.secondary' }} />;
}

// Zona táctil más grande que el icono, sin agrandar la fila: el margen negativo compensa el
// padding, y se anula el tamaño mínimo que el tema da a los botones
const buttonSx = { p: 1, m: -1, minWidth: 0, minHeight: 0, width: 'auto', height: 'auto', flexShrink: 0 };

/**
 * Estado de una tarea: check verde completada, «!» naranja retrasada, círculo gris de hoy o futura, X gris cancelada;
 * círculo punteado si es un turno previsto; un evento lleva un calendario, con su color de Google.
 * Con `onToggle` es un botón que la completa o la reabre (quien lo pasa la cambia al instante), salvo en eventos de Google (solo lectura).
 */
export default function TaskStatusIcon({ tarea, onToggle }) {
  if (!onToggle || isTaskCancelled(tarea) || isGoogleCalendarEvent(tarea)) return <StatusGlyph tarea={tarea} />;

  const handleClick = (event) => {
    event.stopPropagation();
    onToggle(tarea);
  };

  return (
    <IconButton
      onClick={handleClick}
      onTouchStart={(event) => event.stopPropagation()}
      aria-label={isTaskCompleted(tarea) ? 'Marcar como pendiente' : 'Marcar como completada'}
      sx={buttonSx}
    >
      <StatusGlyph tarea={tarea} />
    </IconButton>
  );
}
