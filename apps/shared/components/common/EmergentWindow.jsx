import React from 'react';
import {
  Box,
  Dialog,
  IconButton,
  Typography,
} from '@mui/material';
import { ArrowBack } from '@mui/icons-material';
import useResponsive from '../../hooks/useResponsive';
import {
  emergentWindowBodySx,
  emergentWindowEmbeddedSx,
  emergentWindowHalfPaperSx,
  emergentWindowHeaderSx,
  emergentWindowPaperSx,
  emergentWindowTitleSx,
} from '../../styles/emergentWindowStyles';

/**
 * Ventana emergente compartida (Caja y Foco): páginas, y crear o editar tareas y objetivos.
 * Header: volver, título y acciones. El fondo es el color oscuro del tema, casi opaco.
 */
export default function EmergentWindow({
  open,
  onClose,
  title,
  subtitle,
  headerActions = null,
  halfScreen = false,
  /** Dentro de la página, ocupando su contenedor, en lugar de encima. */
  embedded = false,
  /** Ancho máximo en desktop. */
  maxWidth = 'sm',
  /** Solo si debe quedar sobre otra ventana. */
  zIndex,
  /** Pie fijo bajo el contenido. */
  footer = null,
  bodySx,
  children,
}) {
  const { isMobile } = useResponsive();
  const useHalf = halfScreen && !isMobile;

  const content = (
    <>
      <Box sx={emergentWindowHeaderSx}>
        <IconButton
          aria-label="Volver"
          onClick={onClose}
          size="small"
          sx={{ color: 'text.secondary' }}
        >
          <ArrowBack fontSize="small" />
        </IconButton>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="subtitle1" noWrap sx={emergentWindowTitleSx}>
            {title}
          </Typography>
          {subtitle ? (
            <Typography variant="caption" color="text.secondary" noWrap>
              {subtitle}
            </Typography>
          ) : null}
        </Box>
        {headerActions ? (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25, flexShrink: 0 }}>
            {headerActions}
          </Box>
        ) : null}
      </Box>
      <Box sx={{ ...emergentWindowBodySx, ...bodySx }}>
        {open ? children : null}
      </Box>
      {footer}
    </>
  );

  if (embedded) return open ? <Box sx={emergentWindowEmbeddedSx}>{content}</Box> : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullScreen={isMobile}
      maxWidth={useHalf ? false : maxWidth}
      fullWidth={!useHalf}
      PaperProps={{
        sx: useHalf
          ? { ...emergentWindowPaperSx, ...emergentWindowHalfPaperSx }
          : emergentWindowPaperSx,
      }}
      sx={{
        ...(zIndex ? { zIndex } : null),
        ...(useHalf ? {
          '& .MuiDialog-container': {
            alignItems: 'center',
            justifyContent: 'center',
          },
        } : null),
      }}
    >
      {content}
    </Dialog>
  );
}
