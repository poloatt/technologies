import React, { useMemo } from 'react';
import { Box, Typography } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import {
  groupEntriesIntoDisplayRows,
  groupHistoricalDayEntriesByFranja,
  resolveRutinaItemConfig,
  resolveStackRoutineLabel,
} from '@shared/habits';
import { useRutinas } from '@shared/context';
import { getTimeOfDayLabel } from '@shared/utils/timeOfDayUtils';
import { getRutinaHabitCarouselSurface } from '@shared/styles/habitCarouselStyles';
import HabitCarouselIconButton from '@shared/components/habits/HabitCarouselIconButton';
import HabitFormSectionLabel from '@shared/components/habits/HabitFormSectionLabel';
import { RoutineGroupPill } from '@shared/components/habits/routines';
import useRutinaCadenceBucketController from '../../hooks/useRutinaCadenceBucketController';

/** Día pasado en móvil: todos los hábitos a la vista, un toque para marcar o desmarcar. */
export default function RutinaPastDayGrid({ rutina }) {
  const theme = useTheme();
  const { rutinas } = useRutinas();
  const { habitPrefs, cadenceBuckets, handleDoneToggle } = useRutinaCadenceBucketController({ rutina });
  const { size, iconFontSize } = getRutinaHabitCarouselSurface(theme, { mobile: true });

  const groups = useMemo(
    () => groupHistoricalDayEntriesByFranja({ rutina, cadenceBuckets, allRutinas: rutinas }),
    [rutina, cadenceBuckets, rutinas],
  );

  if (groups.length === 0) {
    return (
      <Typography variant="body2" color="text.secondary" sx={{ py: 6, textAlign: 'center' }}>
        No había hábitos para este día
      </Typography>
    );
  }

  const renderIcon = (entry) => {
    const { section, itemId, Icon, label, franjaKey } = entry;
    if (!Icon) return null;
    return (
      <HabitCarouselIconButton
        key={`${section}-${itemId}`}
        section={section}
        itemId={itemId}
        Icon={Icon}
        label={label}
        itemConfig={resolveRutinaItemConfig(section, itemId, rutina, habitPrefs)}
        itemValue={rutina?.[section]?.[itemId]}
        currentTimeOfDay="MAÑANA"
        rutinaHoy={rutina}
        displayHorario={franjaKey ?? null}
        dense={false}
        interactive
        showCompletionState
        quotaSlot={entry.quotaSlot ?? null}
        size={size}
        iconFontSize={iconFontSize}
        onToggle={handleDoneToggle}
      />
    );
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      {groups.map(({ key, entries }) => (
        <Box key={key}>
          <HabitFormSectionLabel>
            {key === 'GENERAL' ? 'Cualquier momento' : getTimeOfDayLabel(key)}
          </HabitFormSectionLabel>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 1 }}>
            {groupEntriesIntoDisplayRows(entries, { orderStacksByChain: true }).map((row) => (
              row.kind === 'stack' ? (
                <RoutineGroupPill
                  key={row.chainId}
                  label={resolveStackRoutineLabel(row.entries[0]?.chain)}
                  sx={{ maxWidth: '100%' }}
                  bodySx={{ flexWrap: 'wrap', gap: 0.5, px: 1.25 }}
                >
                  {row.entries.map(renderIcon)}
                </RoutineGroupPill>
              ) : renderIcon(row.entry)
            ))}
          </Box>
        </Box>
      ))}
    </Box>
  );
}
