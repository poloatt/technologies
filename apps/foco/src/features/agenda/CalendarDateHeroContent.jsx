import React from 'react';
import { Box, Chip, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { startOfDay } from 'date-fns';
import { formatCalendarDayHeader } from '../toolbar/focoNavigationUtils.js';
import { FONT_SIZE } from '@shared/tipografia/index.js';

/** Pill de % de rutina — tipografía Google Calendar; `subtle` = blanco brilloso suave, `completed` = 100% logrado. */
export function RutinaCompletionPctChip({
  label,
  color = 'primary',
  tooltip = '',
  subtle = false,
  completed = false,
}) {
  const theme = useTheme();
  const paletteColor = theme.palette[color]?.main ?? theme.palette.primary.main;
  const completedStyles = completed
    ? {
      bgcolor: alpha(theme.palette.success.main, 0.18),
      color: theme.palette.mode === 'dark' ? theme.palette.success.light : theme.palette.success.dark,
      boxShadow: `inset 0 1px 0 ${alpha(theme.palette.success.light, 0.28)}`,
    }
    : null;
  const subtleStyles = completedStyles || (subtle
    ? {
      bgcolor: alpha(theme.palette.common.white, 0.1),
      color: alpha(theme.palette.common.white, 0.9),
      boxShadow: `inset 0 1px 0 ${alpha(theme.palette.common.white, 0.16)}`,
    }
    : {
      bgcolor: alpha(paletteColor, 0.12),
      color: paletteColor,
    });

  return (
    <Chip
      size="small"
      label={label}
      title={tooltip || undefined}
      sx={{
        height: 22,
        borderRadius: '9999px',
        flexShrink: 0,
        ...subtleStyles,
        '& .MuiChip-label': {
          px: 0.75,
          py: 0,
          fontSize: FONT_SIZE.md,
          fontWeight: completed ? 600 : 400,
          lineHeight: 1.2,
        },
      }}
    />
  );
}

/** Estilos de barra de progreso rutina — blanco sutil o verde suave al completar 100%. */
export function getRutinaProgressBarSx(theme, { bleedProgressBar = false, completed = false } = {}) {
  const barColor = completed
    ? theme.palette.success.main
    : alpha(theme.palette.common.white, 0.72);
  const barGlow = completed
    ? alpha(theme.palette.success.main, 0.35)
    : alpha(theme.palette.common.white, 0.22);

  return {
    width: '100%',
    height: 4,
    borderRadius: 0,
    mt: 0.5,
    bgcolor: alpha(theme.palette.common.white, 0.08),
    '& .MuiLinearProgress-bar': {
      borderRadius: 0,
      bgcolor: barColor,
      boxShadow: `0 0 10px ${barGlow}`,
    },
    ...(bleedProgressBar && {
      width: { md: `calc(100% + ${theme.spacing(6)})` },
      ml: { md: theme.spacing(-3) },
    }),
  };
}

const DAY_MODE_LABEL = {
  historical: 'Histórico',
  future: 'Futuro',
};

export { DAY_MODE_LABEL };

/**
 * Contenido tipográfico del hero de fecha estilo Google Calendar.
 * Usado por AgendaCalendarDateHeader y navegación de rutinas.
 */
export default function CalendarDateHeroContent({
  date,
  compact = false,
  subtitle = '',
  variant = 'default',
  completionPercentage,
  completionColor = 'primary',
  completionTooltip = '',
  dayMode = null,
  viewingToday = false,
  onGoToToday,
  loading = false,
}) {
  const normalized = startOfDay(date || new Date());
  const { weekday, dayNumber, monthYear } = formatCalendarDayHeader(normalized);
  const isRutina = variant === 'rutina';

  if (isRutina) {
    return (
      <Box
        sx={{
          display: 'flex',
          alignItems: 'flex-end',
          gap: { xs: 0.5, sm: 0.75 },
          minWidth: 0,
        }}
      >
        <Typography
          component="span"
          sx={{
            fontSize: { xs: FONT_SIZE['3xl'], sm: FONT_SIZE['5xl'] },
            fontWeight: 400,
            lineHeight: 1,
            color: 'text.primary',
            flexShrink: 0,
          }}
        >
          {dayNumber}
        </Typography>
        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-start',
            minWidth: 0,
            pb: 0.125,
          }}
        >
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{
              textTransform: 'capitalize',
              fontWeight: 600,
              letterSpacing: '0.04em',
              display: 'block',
              lineHeight: 1.2,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              maxWidth: '100%',
            }}
          >
            {weekday}
          </Typography>
          <Typography
            variant="body1"
            color="text.secondary"
            sx={{
              textTransform: 'capitalize',
              fontWeight: 500,
              lineHeight: 1.2,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              maxWidth: '100%',
            }}
          >
            {monthYear}
          </Typography>
        </Box>
      </Box>
    );
  }

  return (
    <Box>
      <Typography
        variant="caption"
        color="text.secondary"
        sx={{
          textTransform: 'capitalize',
          fontWeight: 600,
          letterSpacing: '0.04em',
          display: 'block',
          lineHeight: 1.2,
        }}
      >
        {weekday}
      </Typography>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'baseline',
          gap: compact ? 0.75 : 1,
          flexWrap: 'wrap',
        }}
      >
        <Typography
          component="span"
          sx={{
            fontSize: compact
              ? { xs: FONT_SIZE['2xl'], sm: FONT_SIZE['3xl'] }
              : { xs: FONT_SIZE['4xl'], sm: FONT_SIZE['5xl'] },
            fontWeight: 400,
            lineHeight: 1,
            color: 'text.primary',
          }}
        >
          {dayNumber}
        </Typography>
        <Typography
          variant={compact ? 'body2' : 'body1'}
          color="text.secondary"
          sx={{ textTransform: 'capitalize', fontWeight: 500 }}
        >
          {monthYear}
        </Typography>
      </Box>
      {subtitle ? (
        <Typography
          variant="caption"
          color="text.disabled"
          sx={{ display: 'block', lineHeight: 1.2 }}
        >
          {subtitle}
        </Typography>
      ) : null}
    </Box>
  );
}
