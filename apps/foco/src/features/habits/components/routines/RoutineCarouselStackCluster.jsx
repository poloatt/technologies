import React from 'react';
import { Box, Tooltip } from '@mui/material';
import RoutineGroupPill from './RoutineGroupPill.jsx';

/**
 * Cluster de hábitos de una rutina en carrusel.
 * showTitleBar: pill con título flotante (Ahora). Si no, iconos planos lado a lado (Luego / Hecho).
 */
export default function RoutineCarouselStackCluster({
  chainId,
  label = null,
  children,
  showTitleBar = true,
}) {
  if (!children) return null;

  if (!showTitleBar) {
    const cluster = (
      <Box
        data-habit-stack={chainId}
        aria-label={label || undefined}
        sx={{
          display: 'inline-flex',
          flex: '0 0 auto',
          flexShrink: 0,
          alignItems: 'center',
          gap: 0.25,
        }}
      >
        {children}
      </Box>
    );

    if (label) {
      return (
        <Tooltip title={label}>
          {cluster}
        </Tooltip>
      );
    }
    return cluster;
  }

  return (
    <RoutineGroupPill
      data-habit-stack={chainId}
      label={label}
      sx={{ flex: '0 0 auto' }}
      bodySx={{ gap: 0.25, px: 1.25 }}
    >
      {children}
    </RoutineGroupPill>
  );
}
