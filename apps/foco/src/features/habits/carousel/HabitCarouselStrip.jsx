import React from 'react';
import { Box } from '@mui/material';
import { getNormalizedToday } from '@shared/utils/dateUtils';
import HabitCarouselRow from './HabitCarouselRow';

/**
 * Franja compacta de action items de rutinas para la fecha seleccionada.
 */
export default function HabitCarouselStrip({ targetDate }) {
  const resolvedDate = targetDate || getNormalizedToday();

  return (
    <Box
      sx={{
        width: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 0.25,
      }}
    >
      <HabitCarouselRow
        mode="ahora"
        variant="iconsRow"
        showDividers={false}
        targetDate={resolvedDate}
      />
    </Box>
  );
}
