import React from 'react';
import { Box, CircularProgress } from '@mui/material';
import RutinaDayStatus from '../../components/RutinaDayStatus';
import useRutinaDay from '../../hooks/useRutinaDay';
import RutinaDayGrid from './RutinaDayGrid';

/** Carrusel colapsado de un día que no es hoy: sus hábitos pendientes en una línea. */
export default function RutinaDayStrip({ day }) {
  const { rutina, readOnly, loading, failed, retry } = useRutinaDay(day);

  return (
    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 52 }}>
      {loading && failed && <RutinaDayStatus failed onRetry={retry} />}
      {loading && !failed && <CircularProgress size={18} aria-label="Cargando el día" />}
      {!loading && <RutinaDayGrid rutina={rutina} readOnly={readOnly} collapsed />}
    </Box>
  );
}
