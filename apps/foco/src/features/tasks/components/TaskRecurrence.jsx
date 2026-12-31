import React from 'react';
import { Box, ButtonBase } from '@mui/material';
import CollapseChevron from '@shared/components/common/CollapseChevron.jsx';
import { PLANNED_TURN_COPY } from '@shared/copy/agendaTerminology.js';
import { getTaskRowScheduleSx } from '@shared/styles/taskListStyles.js';
import { formatTaskWeekday, getAgendaDate } from '@shared/utils/agendaRules.js';
import { isPlannedTurn } from '@shared/utils/recurringTurns.js';

const stop = (event) => event.stopPropagation();
const stopAll = { onClick: stop, onContextMenu: stop, onTouchStart: stop };
const chipSx = { minHeight: 0, minWidth: 0, px: 0.5, mx: -0.5, borderRadius: 0.5, font: 'inherit', color: 'text.primary', '&:hover': { bgcolor: 'action.hover' } };

/** Cuándo toca una recurrente, en un renglón: «Cada Mié · 12:30h». Si hay más fechas, las despliega. */
export function TaskRecurrenceLabel({ label, siguientes, isMobile, open, onToggle, listId }) {
  const lineSx = getTaskRowScheduleSx(isMobile);
  if (siguientes.length === 0) return <Box sx={lineSx}>{label}</Box>;
  return (
    <Box {...stopAll}>
      <ButtonBase
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        title="Ver las fechas que siguen"
        sx={{ fontFamily: 'inherit', fontWeight: 'inherit', letterSpacing: 'inherit', ...lineSx, minHeight: 0, borderRadius: 0.5, '&:hover': { color: 'text.primary' } }}
      >
        {label}
        <CollapseChevron expanded={open} sx={{ my: -0.5 }} />
      </ButtonBase>
    </Box>
  );
}

/** Fechas que siguen, debajo del título; cada una abre su turno con `onOpen(id)`, salvo las previstas. */
export function TaskRecurrenceDates({ id, siguientes, isMobile, onOpen }) {
  return (
    <Box id={id} {...stopAll} sx={{ ...getTaskRowScheduleSx(isMobile), whiteSpace: 'normal', lineHeight: 1.8 }}>
      {siguientes.map((turno, index) => {
        const fecha = formatTaskWeekday(getAgendaDate(turno), { withMonth: true });
        return (
          <React.Fragment key={String(turno._id)}>
            {index > 0 ? ' · ' : null}
            {isPlannedTurn(turno) || !onOpen
              ? <span title={isPlannedTurn(turno) ? PLANNED_TURN_COPY.hint : undefined}>{fecha}</span>
              : <ButtonBase onClick={() => onOpen(turno._id)} sx={chipSx}>{fecha}</ButtonBase>}
          </React.Fragment>
        );
      })}
    </Box>
  );
}
