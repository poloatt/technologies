import React from 'react';
import { Box, Button, CircularProgress, Paper, Typography } from '@mui/material';
import { Info as InfoIcon } from '@mui/icons-material';
import { rutinaPageLoaderSx, rutinaErrorStatePaperSx } from '@shared/styles/rutinaPageStyles';

/** Día que aún no se puede mostrar: cargando, o sin conexión con opción de reintentar. */
export default function RutinaDayStatus({ failed = false, onRetry }) {
  if (failed) {
    return (
      <Paper elevation={0} sx={rutinaErrorStatePaperSx}>
        <InfoIcon color="error" />
        <Typography variant="body2" sx={{ flex: 1 }}>No se pudo cargar este día</Typography>
        <Button size="small" onClick={onRetry}>Reintentar</Button>
      </Paper>
    );
  }

  return (
    <Box sx={rutinaPageLoaderSx} role="status" aria-label="Cargando el día">
      <CircularProgress size={28} />
    </Box>
  );
}
