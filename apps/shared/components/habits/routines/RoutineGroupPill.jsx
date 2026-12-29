import React from 'react';
import { Box } from '@mui/material';
import {
  rutinaRoutineGroupPillSx,
  rutinaRoutineGroupPillLabelSx,
  rutinaRoutineGroupBodySx,
} from '@shared/styles/rutinaPageStyles';

/**
 * Grupo de hábitos de una rutina: pill con outline y título flotando sobre el borde.
 * fieldset/legend abre el hueco en el borde sin necesitar un fondo detrás del título.
 */
export default function RoutineGroupPill({
  label = null,
  completed = false,
  sx,
  bodySx,
  children,
  ...rest
}) {
  return (
    <Box
      component="fieldset"
      sx={{
        ...rutinaRoutineGroupPillSx,
        ...(completed ? { opacity: 0.72 } : null),
        ...sx,
      }}
      {...rest}
    >
      {label ? (
        <Box
          component="legend"
          title={label}
          sx={{
            ...rutinaRoutineGroupPillLabelSx,
            ...(completed ? { textDecoration: 'line-through' } : null),
          }}
        >
          {label}
        </Box>
      ) : null}
      <Box sx={{ ...rutinaRoutineGroupBodySx, ...bodySx }}>
        {children}
      </Box>
    </Box>
  );
}
