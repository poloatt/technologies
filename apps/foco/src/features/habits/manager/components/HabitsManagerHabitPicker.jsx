import React, { useMemo } from 'react';
import { Box, ButtonBase, Skeleton, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import HabitFormSectionLabel from '@shared/components/habits/HabitFormSectionLabel';
import { groupHabitsByRoutine } from '@shared/habits';
import { getIconByName } from '@shared/utils/iconConfig';
import { FONT_SIZE } from '@shared/tipografia';

const rowSx = {
  display: 'flex',
  justifyContent: 'flex-start',
  alignItems: 'center',
  gap: 1,
  width: '100%',
  px: 1.25,
  py: 0.75,
  mb: 0.5,
  borderRadius: 1.5,
  border: '1px solid',
  textAlign: 'left',
  transition: 'border-color 0.15s ease',
};

function HabitRow({ habit, selected, onClick }) {
  const Icon = getIconByName(habit.icon);
  const inactive = habit.activo === false;
  const color = selected ? 'text.primary' : 'text.secondary';

  return (
    <ButtonBase
      role="option"
      aria-selected={selected}
      onClick={onClick}
      sx={{
        ...rowSx,
        borderColor: selected ? 'text.primary' : 'divider',
        opacity: inactive ? 0.55 : 1,
        '&:hover': { borderColor: color },
      }}
    >
      {Icon ? <Icon sx={{ fontSize: '1.1rem', color, flexShrink: 0 }} /> : null}
      <Typography
        variant="body2"
        noWrap
        sx={{
          flex: 1,
          minWidth: 0,
          fontSize: FONT_SIZE.md,
          fontWeight: selected ? 600 : 500,
          color,
          textDecoration: inactive ? 'line-through' : 'none',
        }}
      >
        {habit.label}
      </Typography>
    </ButtonBase>
  );
}

/** Todos los hábitos en una sola lista, agrupados por rutina y los sueltos en «Sin rutina». */
export default function HabitsManagerHabitPicker({
  habits = {},
  habitChains = [],
  selectedSection = null,
  selectedHabitId = null,
  onSelectHabit,
  onAddHabit,
  loading = false,
}) {
  const groups = useMemo(() => groupHabitsByRoutine(habits, habitChains), [habits, habitChains]);

  if (loading && groups.length === 0) {
    return (
      <Box sx={{ p: 1.5, display: 'flex', flexDirection: 'column', gap: 1 }}>
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} variant="rounded" height={44} sx={{ borderRadius: 1.5 }} />
        ))}
      </Box>
    );
  }

  return (
    <Box
      role="listbox"
      aria-label="Hábitos"
      sx={{ flex: 1, minHeight: 0, overflowY: 'auto', px: 1.5, pt: 1, pb: 1 }}
    >
      <ButtonBase
        onClick={onAddHabit}
        sx={{
          ...rowSx,
          borderStyle: 'dashed',
          borderColor: 'divider',
          color: 'text.secondary',
          '&:hover': { borderColor: 'text.secondary', color: 'text.primary' },
        }}
      >
        <AddIcon sx={{ fontSize: '1.1rem', flexShrink: 0 }} />
        <Typography variant="body2" sx={{ fontSize: FONT_SIZE.md, fontWeight: 500, color: 'inherit' }}>
          Agregar hábito
        </Typography>
      </ButtonBase>

      {groups.map((group) => (
        <Box key={group.id ?? 'sin-rutina'} role="group" aria-label={group.label} sx={{ mt: 1 }}>
          <HabitFormSectionLabel inset="pill">{group.label}</HabitFormSectionLabel>
          {group.items.map(({ habit, habitId, section }) => (
            <HabitRow
              key={`${section}:${habitId}`}
              habit={habit}
              selected={habitId === selectedHabitId && section === selectedSection}
              onClick={() => onSelectHabit?.(habitId, section)}
            />
          ))}
        </Box>
      ))}
    </Box>
  );
}
