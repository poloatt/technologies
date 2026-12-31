import React, { useId, useState } from 'react';
import { Box, ButtonBase } from '@mui/material';
import RepeatOutlinedIcon from '@mui/icons-material/RepeatOutlined';
import CollapseChevron from '@shared/components/common/CollapseChevron.jsx';
import { PLANNED_TURN_COPY } from '@shared/copy/agendaTerminology.js';
import { getTaskRowScheduleSx } from '@shared/styles/taskListStyles.js';
import { formatTaskWeekday, getAgendaDate } from '@shared/utils/agendaRules.js';
import { isPlannedTurn } from '@shared/utils/recurringTurns.js';

const stop = (event) => event.stopPropagation();
const chipSx = { px: 0.5, mx: -0.5, borderRadius: 0.5, font: 'inherit', color: 'text.primary', '&:hover': { bgcolor: 'action.hover' } };

/**
 * Segunda línea de una recurrente en «Luego»: «Cada 4 semanas · 3 más». Se despliega para ver las
 * fechas que siguen; cada una abre su turno con `onOpen(id)`, salvo las previstas.
 */
export default function TaskRecurrence({ tarea, repeticion, isMobile, onOpen }) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const { frecuencia, siguientes } = repeticion;
  const lineSx = { ...getTaskRowScheduleSx(isMobile), display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0 };
  const label = (
    <>
      <RepeatOutlinedIcon aria-hidden sx={{ fontSize: '0.9em' }} />
      <span>
        {[
          frecuencia,
          isPlannedTurn(tarea) && PLANNED_TURN_COPY.label,
          siguientes.length > 0 && PLANNED_TURN_COPY.more(siguientes.length),
        ].filter(Boolean).join(' · ')}
      </span>
    </>
  );

  if (siguientes.length === 0) return <Box sx={lineSx}>{label}</Box>;
  return (
    <Box onClick={stop} onContextMenu={stop} onTouchStart={stop} sx={{ alignSelf: 'flex-start', maxWidth: '100%' }}>
      <ButtonBase
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-controls={listId}
        sx={{ ...lineSx, minHeight: 0, borderRadius: 0.5, '&:hover': { color: 'text.primary' } }}
      >
        {label}
        <CollapseChevron expanded={open} />
      </ButtonBase>
      <Box id={listId} hidden={!open} sx={{ ...getTaskRowScheduleSx(isMobile), whiteSpace: 'normal', lineHeight: 1.8 }}>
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
    </Box>
  );
}
