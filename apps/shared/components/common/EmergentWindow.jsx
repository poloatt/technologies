import React from 'react';
import {
  Box,
  Dialog,
  IconButton,
  Typography,
} from '@mui/material';
import CloseOutlined from '@mui/icons-material/CloseOutlined';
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
 * Cubre la cabecera de la app con la suya: cerrar, título y sus propias acciones. El fondo es el color oscuro del tema, casi opaco.
 */
export default function EmergentWindow({
  open,
  onClose,
  title,
  subtitle,
  headerActions = null,
  /** Qué hace la X, si no es cerrar (p. ej. cancelar una selección). */
  closeLabel = 'Cerrar',
  halfScreen = false,
  /** Ventana chica: mide lo que mide su contenido, también en mobile. */
  compact = false,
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
          aria-label={closeLabel}
          title={closeLabel}
          onClick={onClose}
          size="small"
          sx={{ color: 'text.secondary' }}
        >
          <CloseOutlined fontSize="small" />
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
      fullScreen={isMobile && !compact}
      maxWidth={useHalf ? false : maxWidth}
      fullWidth={!useHalf}
      PaperProps={{
        sx: useHalf
          ? { ...emergentWindowPaperSx, ...emergentWindowHalfPaperSx }
          : { ...emergentWindowPaperSx, ...(compact ? { minHeight: 0 } : null) },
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
