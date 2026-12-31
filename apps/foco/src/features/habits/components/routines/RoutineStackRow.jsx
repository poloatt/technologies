import React from 'react';
import { Box } from '@mui/material';
import RoutineGroupPill from './RoutineGroupPill.jsx';
import {
  rutinaStackRowSx,
  rutinaStackRowInlineSx,
  rutinaStackRowCompactSx,
  rutinaStackRowWrapSx,
  rutinaStackRowWrapCompactSx,
} from '../../../rutinas/styles/rutinaPageStyles.js';

/**
 * Fila horizontal compartida para hábitos de una rutina en listas de rutina.
 * @param {'inline' | 'compact' | 'card'} variant
 */
export default function RoutineStackRow({
  chainId,
  chainLabel = null,
  rowKeyPrefix = '',
  variant = 'inline',
  children,
}) {
  if (!children) return null;

  const isCard = variant === 'card';
  const isCompact = variant === 'compact';
  const wrapSx = isCompact ? rutinaStackRowWrapCompactSx : rutinaStackRowWrapSx;
  const rowSx = isCompact
    ? rutinaStackRowCompactSx
    : (isCard ? rutinaStackRowSx : rutinaStackRowInlineSx);

  if (isCard) {
    return (
      <Box
        sx={wrapSx}
        data-habit-stack={chainId}
        id={rowKeyPrefix ? `habit-stack-row-${rowKeyPrefix}-${chainId}` : `habit-stack-row-${chainId}`}
      >
        <RoutineGroupPill label={chainLabel} bodySx={rowSx}>
          {children}
        </RoutineGroupPill>
      </Box>
    );
  }

  return (
    <Box
      sx={wrapSx}
      data-habit-stack={chainId}
      id={rowKeyPrefix ? `habit-stack-row-${rowKeyPrefix}-${chainId}` : `habit-stack-row-${chainId}`}
    >
      <Box sx={rowSx}>
        {children}
      </Box>
    </Box>
  );
}
