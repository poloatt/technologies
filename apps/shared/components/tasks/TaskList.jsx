import React from 'react';
import { Table, TableBody, TableContainer } from '@mui/material';
import TaskRow from './TaskRow';

/**
 * Filas de tareas. Con `floating` van sueltas sobre la página: sin fondo ni divisores;
 * `label` las nombra para lectores de pantalla, porque no llevan título.
 */
export default function TaskList({
  tareas = [], floating = false, label, rowProps, sx,
}) {
  if (tareas.length === 0) return null;
  return (
    <TableContainer sx={{ bgcolor: floating ? 'transparent' : 'background.default', overflowY: 'hidden', ...sx }}>
      <Table
        size="small"
        aria-label={label}
        sx={{ '& .MuiTableCell-root': { borderBottom: 'none' } }}
      >
        <TableBody>
          {tareas.map((tarea) => (
            <TaskRow
              key={String(tarea._id ?? tarea.id ?? '')}
              tarea={tarea}
              floating={floating}
              {...rowProps}
            />
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
