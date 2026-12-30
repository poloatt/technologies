import React from 'react';
import { useDroppable } from '@dnd-kit/core';
import { Box, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { FONT_SIZE } from '@shared/tipografia';
import { useTaskDrag } from './TaskDragProvider';

const outlineSx = (isOver) => ({
  border: '1px dashed',
  borderColor: isOver ? 'primary.main' : 'divider',
  borderRadius: 1,
  bgcolor: ({ palette }) => (isOver ? alpha(palette.primary.main, 0.16) : 'transparent'),
  transition: 'background-color 0.12s ease, border-color 0.12s ease',
});

const panelSx = {
  position: 'relative', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column',
};

/** Sección entera como destino. `target`: { key, label, desde, hasta }. */
export function TaskDropPanel({ target, disabled = false, children }) {
  const drag = useTaskDrag();
  const enabled = !disabled && Boolean(drag) && drag.from !== target.key;
  const { setNodeRef, isOver } = useDroppable({ id: target.key, data: target, disabled: !enabled });
  return (
    <Box ref={setNodeRef} sx={panelSx}>
      {children}
      {enabled ? (
        <Box aria-hidden sx={{ ...outlineSx(isOver), position: 'absolute', inset: 0, pointerEvents: 'none' }} />
      ) : null}
    </Box>
  );
}

function RangeZone({ target }) {
  const { setNodeRef, isOver } = useDroppable({ id: `luego:${target.key}`, data: target });
  return (
    <Box
      ref={setNodeRef}
      sx={{
        ...outlineSx(isOver),
        flex: 1,
        minHeight: 0,
        maxHeight: 80,
        px: 1.5,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 1,
      }}
    >
      <Typography noWrap sx={{ fontSize: FONT_SIZE.base, fontWeight: 500 }}>{target.label}</Typography>
      <Typography noWrap sx={{ fontSize: FONT_SIZE.sm, color: 'text.secondary', flexShrink: 0 }}>{target.hint}</Typography>
    </Box>
  );
}

/**
 * «Luego»: mientras se arrastra, sus tramos ocupan el lugar de la lista, también los que no tienen
 * nada. La lista sigue montada debajo: quitarla cortaría el gesto si empezó en una de sus filas.
 */
export function TaskDropRanges({ targets, children }) {
  const drag = useTaskDrag();
  return (
    <Box sx={panelSx}>
      {children}
      {drag ? (
        <Box
          sx={{
            position: 'absolute', inset: 0, zIndex: 2, bgcolor: 'background.default', display: 'flex', flexDirection: 'column', gap: 0.75,
          }}
        >
          {targets.map((target) => <RangeZone key={target.key} target={target} />)}
        </Box>
      ) : null}
    </Box>
  );
}
