import React, { useCallback } from 'react';
import { Box } from '@mui/material';
import InlineItemConfigImproved, { HABIT_CADENCE_TAB_COLUMN_MIN_WIDTH } from '@shared/components/habits/InlineItemConfigImproved.jsx';
import HabitFormSectionLabel from './HabitFormSectionLabel.jsx';
import {
  TareaFormRow,
  HabitIconPicker,
} from '@shared/components/forms/tareaFormUi';
import { TareaFormIcons } from '@shared/components/forms/tareaFormIcons';

/**
 * Campos de hábito con look & feel alineado a Google Calendar / taskFormUi.
 */
export default function HabitFormFields({
  section,
  icon,
  onIconChange,
  config,
  onConfigChange,
  errors = {},
  showIconPicker = true,
  showCadence = true,
  showCadenceLabel = false,
  hideCadenceTopDivider = false,
}) {
  const handleConfigChange = useCallback((newConfig) => {
    onConfigChange?.(newConfig);
  }, [onConfigChange]);

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column' }}>
      {showIconPicker && (
        <TareaFormRow icon={TareaFormIcons.habitIcon} showDivider={false} align="center">
          <HabitIconPicker
            value={icon}
            onChange={onIconChange}
            error={errors.icon}
          />
        </TareaFormRow>
      )}

      {showCadence && (
        <Box sx={{ width: '100%' }}>
          {showCadenceLabel && (
            <Box sx={{ display: 'flex', width: '100%' }}>
              <Box sx={{ minWidth: HABIT_CADENCE_TAB_COLUMN_MIN_WIDTH, flexShrink: 0 }}>
                <HabitFormSectionLabel inset="tab">Frecuencia</HabitFormSectionLabel>
              </Box>
            </Box>
          )}
          <InlineItemConfigImproved
            config={config}
            onConfigChange={handleConfigChange}
            itemId="new-habit-inline"
            sectionId={section}
            hideActions
            hideTopDivider={hideCadenceTopDivider}
          />
        </Box>
      )}
    </Box>
  );
}
