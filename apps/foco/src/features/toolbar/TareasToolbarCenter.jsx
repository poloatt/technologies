import React from 'react';
import { Box } from '@mui/material';
import useResponsive from '@shared/hooks/useResponsive';
import { TAREAS_TOOLBAR_CENTER_ROW_HEIGHT } from '@shared/navigation/tareasToolbarLayout';
import { useTareasPageView } from '../tasks/list/useTareasPageView';
import AgendaViewModeToggle from './AgendaViewModeToggle';
import TiempoToolbarActions from './TiempoToolbarActions';

/** Acciones de Tareas; en móvil, la agenda suma su selector Semana | Día. */
export default function TareasToolbarCenter() {
  const { isMobile } = useResponsive();
  const isAgendaView = useTareasPageView() === 'agenda';

  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 1,
        width: '100%',
        minWidth: 0,
        height: TAREAS_TOOLBAR_CENTER_ROW_HEIGHT,
        overflow: 'visible',
      }}
    >
      <TiempoToolbarActions section="tareas" dense />
      {isMobile && isAgendaView ? <AgendaViewModeToggle /> : null}
    </Box>
  );
}
