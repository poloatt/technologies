import React from 'react';
import { Box, Paper } from '@mui/material';
import { getCollapseSectionContentSx, getCollapseSectionShellSx } from '../../styles/collapseSectionStyles';
import { useResponsive } from '../../hooks';
import CollapseSectionHeader from './CollapseSectionHeader';

/** Cabecera estática (sin chevron) con el mismo shell que TaskGroupSection. */
export default function CollapseSectionLabel({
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
}) {
  const { isMobile: isMobileResponsive } = useResponsive();
  const isMobile = isMobileProp ?? isMobileResponsive;
  const hasBody = Boolean(children);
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
        collapsible={false}
        showDivider={showDivider && hasBody}
        title={title}
        count={count}
        headerLeading={headerLeading}
        headerTrailing={headerTrailing}
        headerSx={headerSx}
      />
      {hasBody ? <Box sx={bodySx}>{children}</Box> : null}
    </Paper>
  );
}
