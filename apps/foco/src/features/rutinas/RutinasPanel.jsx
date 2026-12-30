import React from 'react';
import { Box, IconButton, Tooltip } from '@mui/material';
import AddOutlined from '@mui/icons-material/AddOutlined';
import TuneOutlined from '@mui/icons-material/TuneOutlined';
import UnfoldLessIcon from '@mui/icons-material/UnfoldLess';
import { HubSectionHeader } from '@shared/components/hub';
import { hubHeaderSlotButtonSx } from '@shared/styles/hubSectionStyles';
import { rutinaExpandedPillHeaderSx, rutinaExpandedPillSx } from '@shared/styles/rutinaPageStyles';
import { dispatchOpenHabitsManager } from '../habits/manager';
import useEnsureTodayRutina from './hooks/useEnsureTodayRutina';
import RutinaDayFeed from './views/feed/RutinaDayFeed';

function PanelAction({ label, onClick, Icon }) {
  return (
    <Tooltip title={label}>
      <IconButton size="small" onClick={onClick} aria-label={label} sx={hubHeaderSlotButtonSx}>
        <Icon sx={{ fontSize: '1.1rem' }} />
      </IconButton>
    </Tooltip>
  );
}

/** Carrusel de rutinas extendido dentro de Tareas: feed de días, con «Hecho hoy» al final. */
export default function RutinasPanel({ onCollapse }) {
  useEnsureTodayRutina();

  return (
    <Box
      component="section"
      aria-label="Rutinas"
      sx={{
        ...rutinaExpandedPillSx,
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <HubSectionHeader
        title="Rutinas"
        headerSx={rutinaExpandedPillHeaderSx}
        trailing={(
          <Box sx={{ display: 'flex', flexShrink: 0, color: 'text.secondary' }}>
            <PanelAction label="Personalizar hábitos" onClick={() => dispatchOpenHabitsManager()} Icon={TuneOutlined} />
            <PanelAction label="Crear hábito o rutina" onClick={() => dispatchOpenHabitsManager({ create: true })} Icon={AddOutlined} />
            <PanelAction label="Contraer rutinas" onClick={onCollapse} Icon={UnfoldLessIcon} />
          </Box>
        )}
      />
      <RutinaDayFeed />
    </Box>
  );
}
