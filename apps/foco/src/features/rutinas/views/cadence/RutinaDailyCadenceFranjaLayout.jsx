import React, { useMemo } from 'react';
import { useRutinas } from '../../context/RutinasContext.jsx';
import { groupDailyCadenceBucketByFranjaSchedule } from '@shared/habits';
import RutinaDayGroupList from '../section/RutinaDayGroupList';

/** Hábitos diarios de hoy: Ahora (franjas atrasadas + activa, apilados por rutina) y Luego. */
export default function RutinaDailyCadenceFranjaLayout({
  bucket,
  rutina,
  readOnly,
  onItemClick,
  habits = null,
  habitsPreferences = {},
}) {
  const { rutinas } = useRutinas();
  const { sinHacer, ahora, luego, activeFranja } = useMemo(
    () => groupDailyCadenceBucketByFranjaSchedule(bucket, rutina, rutinas, { habits }),
    [bucket, rutina, rutinas, habits],
  );

  if (sinHacer.length + ahora.length + luego.length === 0) return null;

  return (
    <RutinaDayGroupList
      today={ahora}
      sinHacer={sinHacer}
      luego={luego}
      rutina={rutina}
      habits={habits}
      readOnly={readOnly}
      multiSection
      hideNotToday
      habitsPreferences={habitsPreferences}
      useSectionFranjaLayout
      activeFranja={activeFranja}
      rowKeyPrefix="daily-cadence"
      onItemClick={(itemId, event, horario, section) => onItemClick(section, itemId, event, horario)}
    />
  );
}
