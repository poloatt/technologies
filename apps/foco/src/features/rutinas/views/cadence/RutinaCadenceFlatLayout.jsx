import React, { useMemo } from 'react';
import { Box, Typography } from '@mui/material';
import { buildRutinaGlobalDoneItems } from '@shared/habits';
import { collapseSectionStackSx } from '@shared/styles/collapseSectionStyles';
import useRutinaCadenceBucketController from '../../hooks/useRutinaCadenceBucketController';
import RutinaDayGroupList from '../section/RutinaDayGroupList';
import RutinaDoneSection from '../section/RutinaDoneSection';
import RutinaDailyCadenceFranjaLayout from './RutinaDailyCadenceFranjaLayout';
import RutinaWeeklyCadenceDayLayout from './RutinaWeeklyCadenceDayLayout';

/** Hoy: Ahora / Luego → hábitos de otras cadencias → Hecho hoy. */
export default function RutinaCadenceFlatLayout({ rutina, readOnly = false }) {
  const {
    habits,
    habitPrefs,
    cadenceBuckets,
    handleItemClick,
    handleDoneToggle,
  } = useRutinaCadenceBucketController({ rutina, readOnly });

  const doneItems = useMemo(
    () => buildRutinaGlobalDoneItems(cadenceBuckets, rutina),
    [cadenceBuckets, rutina],
  );

  if (cadenceBuckets.length === 0) {
    return (
      <Box sx={{ py: 4, textAlign: 'center' }}>
        <Typography variant="body2" color="text.secondary">
          No hay hábitos activos para mostrar
        </Typography>
      </Box>
    );
  }

  const daily = cadenceBuckets.find((bucket) => bucket.id === 'DIARIO');
  const weekly = cadenceBuckets.find((bucket) => bucket.id === 'SEMANAL');
  const others = cadenceBuckets.filter((bucket) => bucket !== daily && bucket !== weekly);
  const common = {
    rutina,
    readOnly,
    habits,
    habitsPreferences: habitPrefs,
  };

  return (
    <Box sx={{ ...collapseSectionStackSx, flex: 1 }}>
      {daily && (
        <RutinaDailyCadenceFranjaLayout {...common} bucket={daily} onItemClick={handleItemClick} />
      )}
      {!daily && weekly && (
        <RutinaWeeklyCadenceDayLayout {...common} bucket={weekly} onItemClick={handleItemClick} />
      )}
      {others.map((bucket) => (
        <RutinaDayGroupList
          key={bucket.id}
          {...common}
          today={bucket.today}
          multiSection
          hideNotToday
          hideGroupHeadings
          rowKeyPrefix={bucket.id}
          onItemClick={(itemId, event, horario, section) => handleItemClick(section, itemId, event, horario)}
        />
      ))}
      <RutinaDoneSection
        entries={doneItems}
        rutina={rutina}
        habitPrefs={habitPrefs}
        readOnly={readOnly}
        onToggle={handleDoneToggle}
      />
    </Box>
  );
}
