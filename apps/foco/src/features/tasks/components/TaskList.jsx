import React from 'react';
import { Table, TableBody, TableContainer } from '@mui/material';
import TaskRow from './TaskRow.jsx';

/**
 * Filas de tareas. Con `floating` van sueltas sobre la página: sin fondo ni divisores;
 * `label` las nombra para lectores de pantalla, porque no llevan título.
 * `rowProps` va en todas las filas (`rowProps.Row` cambia el componente de la fila) y `getRowProps(tarea)` agrega lo propio de cada una.
 */
export default function TaskList({
  tareas = [], floating = false, label, rowProps, getRowProps, sx,
}) {
  if (tareas.length === 0) return null;
  const { Row = TaskRow, ...commonProps } = rowProps || {};
  return (
    <TableContainer sx={{ bgcolor: floating ? 'transparent' : 'background.default', overflowY: 'hidden', ...sx }}>
      <Table
        size="small"
        aria-label={label}
        sx={{ '& .MuiTableCell-root': { borderBottom: 'none' } }}
      >
        <TableBody>
          {tareas.map((tarea) => (
            <Row
              key={String(tarea._id ?? tarea.id ?? '')}
              tarea={tarea}
              floating={floating}
              {...commonProps}
              {...getRowProps?.(tarea)}
            />
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
