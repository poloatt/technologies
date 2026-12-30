import React, { memo } from 'react';
import { Box, Typography } from '@mui/material';
import RutinaCadenceFlatLayout from './views/cadence/RutinaCadenceFlatLayout';
import { toISODateString, parseAPIDate } from '@shared/utils/dateUtils';

/** Vista de hoy: layout plano por cadencia. */
export function RutinaDayView({
  rutina,
  readOnly = false,
}) {
  const rutinaDateKey = (() => {
    try {
      return rutina?.fecha ? toISODateString(parseAPIDate(rutina.fecha)) : 'no-rutina';
    } catch {
      return rutina?._id || rutina?.fecha || 'no-rutina';
    }
  })();

  if (!rutina?._id) {
    return (
      <Box sx={{ textAlign: 'center', py: 6 }}>
        <Typography color="text.secondary">
          No hay ninguna rutina para mostrar
        </Typography>
      </Box>
    );
  }

  return (
    <Box key={rutinaDateKey} sx={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
      <RutinaCadenceFlatLayout
        rutina={rutina}
        readOnly={readOnly}
      />
    </Box>
  );
}

export default memo(RutinaDayView);
