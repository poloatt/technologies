import React, { useEffect, useState } from 'react';
import {
  Box,
  Collapse,
  ListItemButton,
  Popover,
  Typography,
} from '@mui/material';
import { isSameDay } from 'date-fns';
import BottomSheet from '@shared/components/common/BottomSheet';
import {
  InlineDatePicker,
  TAREA_FORM_ACTION_ICON_SIZE,
  TareaFormPillButton,
  tareaFormPickerPopoverPaperSx,
} from '@shared/components/forms/tareaFormUi';
import { getAnchorDate, formatTaskRowSchedule, isTaskArchived } from '@shared/utils/agendaRules';
import { getQuickDays } from '@shared/utils/taskScheduleMove';
import { FONT_SIZE } from '@shared/tipografia';
import { getTareaActions } from './tareaActionList';

const captionSx = { fontSize: FONT_SIZE.xs, color: 'text.secondary' };

function MenuContent({ actionProps, onReschedule, title, dense }) {
  const { tarea } = actionProps;
  const [picking, setPicking] = useState(false);
  const [confirming, setConfirming] = useState(null);
  const anchor = getAnchorDate(tarea);
  const canMove = Boolean(onReschedule) && !isTaskArchived(tarea);

  return (
    <Box sx={{ pb: 0.5 }}>
      <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, px: 2, pt: dense ? 1.25 : 0.5, pb: 1 }}>
        <Typography noWrap sx={{ flex: 1, minWidth: 0, fontSize: FONT_SIZE.base, fontWeight: 500 }}>
          {title}
        </Typography>
        <Typography sx={{ ...captionSx, flexShrink: 0 }}>{anchor ? formatTaskRowSchedule(tarea) : 'Sin fecha'}</Typography>
      </Box>

      {canMove && (
        <Box sx={{ px: 2, pb: 1, borderBottom: 1, borderColor: 'divider' }}>
          <Typography sx={{ ...captionSx, mb: 0.75 }}>Mover a</Typography>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
            {getQuickDays().filter(({ date }) => !anchor || !isSameDay(date, anchor)).map(({ key, label, date }) => (
              <TareaFormPillButton key={key} onClick={() => onReschedule(tarea, date)}>{label}</TareaFormPillButton>
            ))}
            <TareaFormPillButton onClick={() => setPicking((prev) => !prev)}>Otro día</TareaFormPillButton>
          </Box>
          <Collapse in={picking} unmountOnExit>
            <InlineDatePicker value={anchor} onChange={(date) => date && onReschedule(tarea, date)} />
          </Collapse>
        </Box>
      )}

      <Box sx={{ pt: 0.5 }}>
        {getTareaActions(actionProps).map(({ key, Icon, label, color, disabled, confirm, onClick }) => {
          const asking = confirming === key;
          return (
            <ListItemButton
              key={key}
              disabled={disabled}
              onClick={() => (confirm && !asking ? setConfirming(key) : onClick())}
              sx={{
                gap: 1.5,
                px: 2,
                py: 0,
                minHeight: dense ? 34 : 44,
                fontSize: dense ? FONT_SIZE.md : FONT_SIZE.base,
                color: confirm ? 'error.light' : 'text.primary',
              }}
            >
              <Icon sx={{ fontSize: TAREA_FORM_ACTION_ICON_SIZE, color: confirm ? 'inherit' : color || 'text.secondary' }} />
              {asking ? '¿Eliminar? Toca otra vez para confirmar' : label}
            </ListItemButton>
          );
        })}
      </Box>
    </Box>
  );
}

/**
 * Menú rápido de una tarea: hoja inferior en móvil, menú junto al cursor en escritorio.
 * `position` ({ top, left }) es dónde se hizo clic; sin él se ancla a la fila.
 */
export default function TareaQuickMenu({ open, onClose, isMobile, anchorEl, position, ...content }) {
  // Cada apertura empieza de cero: sin calendario abierto ni borrado a medio confirmar
  const [opening, setOpening] = useState(0);
  useEffect(() => {
    if (open) setOpening((n) => n + 1);
  }, [open]);

  if (isMobile) {
    return (
      <BottomSheet open={open} onClose={onClose}>
        <MenuContent key={opening} {...content} />
      </BottomSheet>
    );
  }

  return (
    <Popover
      open={open}
      onClose={onClose}
      anchorEl={anchorEl}
      anchorReference={position ? 'anchorPosition' : 'anchorEl'}
      anchorPosition={position || undefined}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
      slotProps={{
        paper: {
          sx: { ...tareaFormPickerPopoverPaperSx, backgroundImage: 'none', width: 300 },
        },
      }}
    >
      <MenuContent key={opening} dense {...content} />
    </Popover>
  );
}
