import React from 'react';
import { Box, TableCell, TableRow } from '@mui/material';
import { getTaskRowCellPadding } from '../../styles/taskListStyles';

/**
 * Fila de lista en un renglón, la misma en tareas (Foco) y movimientos (Caja): lo que va antes
 * del título (`leading`), el contenido y, a la derecha, una columna corta (`trailing`).
 * El aspecto de la fila lo da `sx` (ver `getTaskRowSx`).
 */
const ListRow = React.forwardRef(function ListRow(
  { isMobile = false, leading = null, trailing = null, trailingWidth, children, ...rowProps },
  ref,
) {
  const cellPad = getTaskRowCellPadding(isMobile);
  return (
    <TableRow ref={ref} {...rowProps}>
      {/* maxWidth 0: un título largo se recorta en vez de empujar la columna derecha fuera de la pantalla */}
      <TableCell sx={{ ...cellPad, width: '100%', maxWidth: 0 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minHeight: 0 }}>
          {leading}
          <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
            {children}
          </Box>
        </Box>
      </TableCell>
      <TableCell align="right" sx={{ ...cellPad, width: trailingWidth ?? (isMobile ? 84 : 120) }}>
        {trailing}
      </TableCell>
    </TableRow>
  );
});

export default ListRow;
