import React from 'react';
import { Box, Paper } from '@mui/material';
import { getCollapseSectionContentSx, getCollapseSectionShellSx } from '../../styles/collapseSectionStyles';
import { useResponsive } from '../../hooks';
import CollapseSectionHeader from '../collapse/CollapseSectionHeader';

/**
 * Sección con cabecera colapsable y contenido siempre visible debajo.
 * Mismo shell/cabecera que TaskGroupSection (p. ej. SIN HACER, HECHO).
 */
export default function CollapseSectionToggle({
  expanded,
  onToggle,
  title,
  count,
  headerLeading = null,
  headerTrailing = null,
  children = null,
  shellSx,
  contentSx,
  headerSx,
  showDivider = true,
  isMobile: isMobileProp,
  'aria-label': ariaLabel,
}) {
  const { isMobile: isMobileResponsive } = useResponsive();
  const isMobile = isMobileProp ?? isMobileResponsive;
  const bodySx = { ...getCollapseSectionContentSx(isMobile), ...contentSx };

  return (
    <Paper
      elevation={0}
      sx={{
        ...getCollapseSectionShellSx(isMobile),
        ...shellSx,
      }}
    >
      <CollapseSectionHeader
        expanded={expanded}
        onToggle={onToggle}
        showDivider={showDivider && expanded}
        title={title}
        count={count}
        headerLeading={headerLeading}
        headerTrailing={headerTrailing}
        headerSx={headerSx}
        aria-label={ariaLabel}
      />
      {children ? (
        <Box sx={bodySx}>{children}</Box>
      ) : null}
    </Paper>
  );
}
