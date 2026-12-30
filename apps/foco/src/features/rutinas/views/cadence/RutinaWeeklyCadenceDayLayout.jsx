import React, { useMemo } from 'react';
import { Box } from '@mui/material';
import { groupWeeklyCadenceByWeekday, resolveActiveDailyFranja, mergeLuegoWeekdayGroups } from '@shared/habits';
import { collapseSectionStackSx } from '@shared/styles/collapseSectionStyles';
import RutinaDayGroupList from '../section/RutinaDayGroupList';

/** Datos de pendientes semanales para incrustar en Luego del Diario. */
export function useWeeklyCadenceLuegoGroups(bucket, rutina) {
  return useMemo(() => {
    if (!bucket) return { pendingWeekdayGroups: [] };
    const weekdayGroups = groupWeeklyCadenceByWeekday(bucket, rutina);
    return {
      pendingWeekdayGroups: weekdayGroups.filter((group) => group.pending.length > 0),
    };
  }, [bucket, rutina]);
}

/**
 * Bucket Semanal (standalone): pendientes por día dentro de «Luego»
 * con subsecciones floating (Lunes, Martes, …).
 * Los hábitos que tocan hoy se muestran en Diario, no aquí.
 */
export default function RutinaWeeklyCadenceDayLayout({
  bucket,
  rutina,
  readOnly,
  onItemClick,
  habits = null,
  habitsPreferences = {},
  localDataBySection = {},
  onReorderSection,
  luegoWeekdayGroupsExtra = [],
  hideNotToday = false,
}) {
  const { pendingWeekdayGroups } = useWeeklyCadenceLuegoGroups(bucket, rutina);
  const luegoWeekdayGroups = useMemo(
    () => mergeLuegoWeekdayGroups(pendingWeekdayGroups, luegoWeekdayGroupsExtra),
    [pendingWeekdayGroups, luegoWeekdayGroupsExtra],
  );

  return (
    <Box sx={collapseSectionStackSx}>
      {luegoWeekdayGroups.length > 0 && (
        <RutinaDayGroupList
          today={[]}
          notToday={[]}
          luego={[]}
          luegoWeekdayGroups={luegoWeekdayGroups}
          rutina={rutina}
          habits={habits}
          readOnly={readOnly}
          sortable={!readOnly && typeof onReorderSection === 'function'}
          multiSection
          hideGroupHeadings
          showSectionCounts
          expandableCarousels
          activeFranja={resolveActiveDailyFranja(rutina)}
          habitsPreferences={habitsPreferences}
          localDataBySection={localDataBySection}
          rowKeyPrefix="weekly-cadence"
          onReorderSection={onReorderSection}
          onItemClick={(itemId, event, horario, entrySection) => {
            onItemClick(entrySection, itemId, event, horario);
          }}
        />
      )}
    </Box>
  );
}
