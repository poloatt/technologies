import React, { useMemo } from 'react';
import { Box, Typography } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import {
  isHabitAdvanceable,
  groupEntriesIntoDisplayRows,
  resolveRutinaItemConfig,
  resolveRoutineDisplayName,
  splitDayHabitEntries,
} from '@shared/habits';
import { useRutinas } from '../../context/RutinasContext.jsx';
import { RUTINA_FUTURE_PREVIEW_COPY } from '@shared/copy/agendaTerminology';
import { getRutinaHabitCarouselSurface } from '../../../habits/styles/habitCarouselStyles.js';
import { RUTINA_HABIT_ICON_SIZE } from '@shared/styles/rutinaIconTokens';
import HabitIconScrollRow from '../../../habits/components/HabitIconScrollRow.jsx';
import HabitCarouselIconButton from '../../../habits/components/HabitCarouselIconButton.jsx';
import { RoutineGroupPill } from '../../../habits/components/routines/index.js';
import RutinaDoneSection from '../section/RutinaDoneSection';
import useRutinaCadenceBucketController from '../../hooks/useRutinaCadenceBucketController';
import useHabitDoneToday from '../../hooks/useHabitDoneToday';

/**
 * Un día que no es hoy, agrupado como hoy: una línea deslizable por rutina y, debajo, los
 * hábitos sin rutina; los hechos van aparte, abajo. Con `collapsed`, solo los pendientes, en una sola línea.
 * En el pasado un toque marca o desmarca ese día, y el menú permite darlo por hecho hoy.
 * En el futuro un toque lo da por hecho hoy y cubre ese turno.
 */
export default function RutinaDayGrid({ rutina, readOnly = false, collapsed = false }) {
  const theme = useTheme();
  const { rutinas } = useRutinas();
  const { habitPrefs, cadenceBuckets, handleDoneToggle } = useRutinaCadenceBucketController({ rutina, readOnly });
  const { doneToday, isDoneToday } = useHabitDoneToday(rutina);
  const { size: carouselSize, iconFontSize } = getRutinaHabitCarouselSurface(theme, { mobile: true });
  const size = collapsed ? carouselSize : RUTINA_HABIT_ICON_SIZE.carouselDefault;

  const { routines, loose, done } = useMemo(() => {
    const split = splitDayHabitEntries({ rutina, cadenceBuckets, allRutinas: rutinas });
    const rows = groupEntriesIntoDisplayRows(split.pending, { orderStacksByChain: true });
    return {
      done: split.done,
      routines: rows.filter((row) => row.kind === 'stack'),
      loose: rows.filter((row) => row.kind === 'single').map((row) => row.entry),
    };
  }, [rutina, cadenceBuckets, rutinas]);

  if (routines.length + loose.length + done.length === 0) {
    return (
      <Typography variant="body2" color="text.secondary" sx={{ py: collapsed ? 1.75 : 6, textAlign: 'center' }}>
        {readOnly ? RUTINA_FUTURE_PREVIEW_COPY.emptyBody : 'No había hábitos para este día'}
      </Typography>
    );
  }

  const renderIcon = (entry, guardClick) => {
    const { section, itemId, Icon, label, franjas } = entry;
    if (!Icon) return null;
    const itemConfig = resolveRutinaItemConfig(section, itemId, rutina, habitPrefs);
    // En el futuro (solo lectura) lo único que se puede hacer es adelantar
    const canAdvance = readOnly && isHabitAdvanceable(itemConfig);
    const alreadyDone = isDoneToday(section, itemId);
    const horario = franjas?.[0] ?? null;
    // Con varias franjas, cuál se hizo hoy se elige en el día de hoy
    const dayActions = franjas?.length > 1 ? null : [
      {
        label: alreadyDone ? 'Ya está hecho hoy' : 'Hecho hoy',
        primary: true,
        disabled: alreadyDone,
        onClick: () => doneToday(entry, itemConfig),
      },
      ...(readOnly ? [] : [{
        label: 'Hecho ese día',
        onClick: () => handleDoneToggle(section, itemId, horario),
      }]),
    ];
    const icon = (
      <HabitCarouselIconButton
        key={`${section}-${itemId}`}
        section={section}
        itemId={itemId}
        Icon={Icon}
        label={label}
        itemConfig={itemConfig}
        itemValue={rutina?.[section]?.[itemId]}
        currentTimeOfDay="MAÑANA"
        rutinaHoy={rutina}
        displayHorario={horario}
        franjas={franjas ?? null}
        dense={false}
        interactive={!readOnly || canAdvance}
        dayActions={dayActions}
        showCompletionState
        quotaSlot={entry.quotaSlot ?? null}
        size={size}
        iconFontSize={iconFontSize}
        onToggle={(...args) => {
          if (guardClick()) return;
          if (canAdvance) doneToday(entry, itemConfig);
          else handleDoneToggle(...args);
        }}
      />
    );
    if (!readOnly || canAdvance) return icon;
    return (
      <Box key={`${section}-${itemId}`} component="span" sx={{ display: 'inline-flex', opacity: 0.45 }}>
        {icon}
      </Box>
    );
  };

  const renderLine = (entries) => (
    <HabitIconScrollRow
      itemCount={entries.length}
      iconSize={size}
      gap={0.35}
      fadeColor={theme.palette.background.default}
      showEdgeCaps={false}
    >
      {(guardClick) => entries.map((entry) => renderIcon(entry, guardClick))}
    </HabitIconScrollRow>
  );

  if (collapsed && routines.length + loose.length === 0) {
    return (
      <Typography variant="body2" color="text.secondary" sx={{ py: 1.75, textAlign: 'center' }}>
        Sin hábitos pendientes
      </Typography>
    );
  }

  if (collapsed) return renderLine([...routines.flatMap(({ entries }) => entries), ...loose]);

  return (
    <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      {routines.map(({ chainId, entries }) => (
        <RoutineGroupPill key={chainId} label={resolveRoutineDisplayName(entries[0]?.chain)}>
          {renderLine(entries)}
        </RoutineGroupPill>
      ))}
      {loose.length > 0 && (
        <Box role="group" aria-label="Sin rutina" sx={{ display: 'flex', px: 1 }}>
          {renderLine(loose)}
        </Box>
      )}
      <RutinaDoneSection
        entries={done}
        rutina={rutina}
        habitPrefs={habitPrefs}
        readOnly={readOnly}
        onToggle={handleDoneToggle}
      />
    </Box>
  );
}
