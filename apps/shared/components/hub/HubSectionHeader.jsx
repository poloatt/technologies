import React from 'react';
import { Box, CardActionArea, Typography } from '@mui/material';
import { ChevronRightOutlined } from '@mui/icons-material';
import { DynamicIcon } from '../common/DynamicIcon';
import CollapseChevron from '../common/CollapseChevron';
import {
  HUB_SECTION,
  hubSectionHeaderSx,
  hubSectionTitleSx,
  hubSectionCountSx,
  hubSectionCollapsibleHeaderSx,
  hubHeaderIconSx,
  hubHeaderSlotButtonSx,
} from '../../styles/hubSectionStyles';

/**
 * Cabecera tintada de sección hub (Caja, Foco, Pulso).
 * Navegable con onTitleClick, o plegable con onToggle + expanded (chevron a la derecha).
 */
export default function HubSectionHeader({
  title,
  onTitleClick,
  iconKey,
  isActive = false,
  headerSx,
  titleSx,
  action = null,
  count = null,
  leading = null,
  trailing = null,
  expanded,
  onToggle,
  'aria-label': ariaLabel,
}) {
  const titleRow = (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 0 }}>
      {iconKey ? (
        <DynamicIcon iconKey={iconKey} size="small" sx={hubHeaderIconSx} />
      ) : null}
      {leading}
      <Typography
        variant="body2"
        noWrap
        title={typeof title === 'string' ? title : undefined}
        sx={{ ...hubSectionTitleSx, flex: '0 1 auto', ...titleSx }}
      >
        {title}
        {count != null ? (
          <Box component="span" sx={hubSectionCountSx}>{count}</Box>
        ) : null}
      </Typography>
      {onTitleClick ? (
        <ChevronRightOutlined
          sx={{ fontSize: 16, color: isActive ? 'primary.main' : 'text.disabled' }}
        />
      ) : null}
    </Box>
  );

  const mergedHeaderSx = { ...hubSectionHeaderSx, ...headerSx };

  if (onToggle) {
    return (
      <Box
        role="button"
        tabIndex={0}
        aria-expanded={Boolean(expanded)}
        aria-label={ariaLabel}
        onClick={onToggle}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          onToggle(event);
        }}
        sx={{ ...hubSectionHeaderSx, ...hubSectionCollapsibleHeaderSx, ...headerSx }}
      >
        {titleRow}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexShrink: 0 }}>
          {trailing}
          <CollapseChevron expanded={expanded} />
        </Box>
      </Box>
    );
  }

  if (action) {
    return (
      <Box
        sx={{
          ...mergedHeaderSx,
          position: 'relative',
          width: '100%',
          justifyContent: 'center',
          overflow: 'hidden',
        }}
      >
        {onTitleClick ? (
          <CardActionArea
            onClick={onTitleClick}
            sx={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              height: HUB_SECTION.headerHeight,
              minHeight: HUB_SECTION.headerHeight,
              maxHeight: HUB_SECTION.headerHeight,
            }}
          >
            {titleRow}
          </CardActionArea>
        ) : (
          titleRow
        )}
        <Box
          sx={{
            position: 'absolute',
            right: 0.5,
            top: 0,
            bottom: 0,
            zIndex: 1,
            display: 'flex',
            alignItems: 'center',
            '& button': hubHeaderSlotButtonSx,
          }}
          onClick={(event) => event.stopPropagation()}
          onPointerDown={(event) => event.stopPropagation()}
        >
          {action}
        </Box>
      </Box>
    );
  }

  if (onTitleClick) {
    return (
      <CardActionArea onClick={onTitleClick} sx={mergedHeaderSx}>
        {titleRow}
      </CardActionArea>
    );
  }

  return (
    <Box sx={trailing ? { ...mergedHeaderSx, justifyContent: 'space-between' } : mergedHeaderSx}>
      {titleRow}
      {trailing}
    </Box>
  );
}
