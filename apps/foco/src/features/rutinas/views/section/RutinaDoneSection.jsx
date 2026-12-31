import React from 'react';
import { Box } from '@mui/material';
import { format } from 'date-fns';
import { useTheme } from '@mui/material/styles';
import {
  getAdvancedDoneDay,
  resolveEntryFranjaFocusHorario,
  resolveHabitDoneTone,
  resolveRutinaItemConfig,
} from '@shared/habits';
import { RUTINA_DAY_GROUP_COPY, RUTINA_DONE_GROUP_COPY } from '@shared/copy/agendaTerminology';
import HabitCarouselIconButton from '../../../habits/components/HabitCarouselIconButton.jsx';
import HabitIconScrollRow from '../../../habits/components/HabitIconScrollRow.jsx';
import { RoutineGroupPill } from '../../../habits/components/routines/index.js';
import { getRutinaHabitCarouselSurface } from '../../../habits/styles/habitCarouselStyles.js';
import { RUTINA_HABIT_ICON_SIZE } from '@shared/styles/rutinaIconTokens';
import { getCurrentTimeOfDay } from '@shared/utils/timeOfDayUtils';
import { parseAPIDate } from '@shared/utils/dateUtils';
import { getRutinaDayMode } from '@shared/utils/rutinaDayMode';

const LABEL_BY_DAY_MODE = {
  today: RUTINA_DONE_GROUP_COPY.doneToday,
  future: RUTINA_DONE_GROUP_COPY.doneBefore,
};

function resolveEntryHorario(entry) {
  const focusHorario = resolveEntryFranjaFocusHorario(entry);
  if (focusHorario) return focusHorario;
  const horarios = Array.isArray(entry.config?.horarios) ? entry.config.horarios : [];
  return horarios.length === 1 ? String(horarios[0]).toUpperCase() : null;
}

/**
 * Hábitos hechos de un día: como un grupo de rutina pero sin borde, en una línea deslizable y
 * siempre abajo (el contenedor debe ser una columna flex que ocupe el alto disponible).
 */
export default function RutinaDoneSection({
  entries = [], rutina, habitPrefs = {}, readOnly = false, onToggle,
}) {
  const theme = useTheme();
  const { iconFontSize } = getRutinaHabitCarouselSurface(theme, { mobile: true });
  const size = RUTINA_HABIT_ICON_SIZE.carouselDefault;
  if (entries.length === 0) return null;

  const dayMode = getRutinaDayMode(rutina?.fecha);

  return (
    <Box sx={{ mt: 'auto', position: 'sticky', bottom: 0, zIndex: 2, pb: 1, bgcolor: 'background.default' }}>
      <RoutineGroupPill
        outlined={false}
        label={`${LABEL_BY_DAY_MODE[dayMode] || RUTINA_DAY_GROUP_COPY.done} · ${entries.length}`}
      >
        <HabitIconScrollRow
          itemCount={entries.length}
          iconSize={size}
          gap={0.35}
          fadeColor={theme.palette.background.default}
          showEdgeCaps={false}
        >
          {(guardClick) => entries.map((entry) => {
            const { section, itemId, Icon, label, franjas, franjaKey } = entry;
            if (!Icon) return null;
            const itemConfig = resolveRutinaItemConfig(section, itemId, rutina, habitPrefs);
            const itemValue = entry.itemValue ?? rutina?.[section]?.[itemId];
            const advancedOn = dayMode === 'future' && getAdvancedDoneDay(rutina, section, itemId, itemConfig);
            return (
              <HabitCarouselIconButton
                key={`${section}-${itemId}-${franjaKey || 'dia'}`}
                section={section}
                itemId={itemId}
                Icon={Icon}
                label={advancedOn ? `${label} — hecho el ${format(parseAPIDate(advancedOn), 'd/M')}` : label}
                itemConfig={itemConfig}
                itemValue={itemValue}
                currentTimeOfDay={getCurrentTimeOfDay()}
                rutinaHoy={rutina}
                displayHorario={franjas ? franjas[0] ?? null : resolveEntryHorario(entry)}
                franjas={franjas ?? null}
                dense={false}
                interactive={!readOnly}
                showCompletionState
                consolidateDoneFranjas={!franjas}
                doneTone={resolveHabitDoneTone({ config: itemConfig, itemValue, itemId, section, rutina }) || 'today'}
                size={size}
                iconFontSize={iconFontSize}
                onToggle={(...args) => {
                  if (!guardClick()) onToggle?.(...args);
                }}
              />
            );
          })}
        </HabitIconScrollRow>
      </RoutineGroupPill>
    </Box>
  );
}
