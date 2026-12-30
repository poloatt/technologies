import React from 'react';
import { Box } from '@mui/material';
import TaskGroupSection from './TaskGroupSection';
import TaskList from './TaskList';
import TaskStatusIcon from './TaskStatusIcon';
import { getTaskStatusSectionSx } from '../../styles/taskListStyles';

/**
 * Sección plegable de tareas de un mismo estado (retrasadas, pendientes, completadas).
 * Plegada, la cabecera lleva el icono del estado; abierta lo muestran las filas y el de la
 * cabecera se oculta sin ceder su lugar, para que el título no se corra.
 * `showStatus` en false: para grupos que no son de un estado (p. ej. «Mañana»), sin icono.
 * Dentro de una columna flex, abierta ocupa lo que necesita y desplaza sus filas por dentro:
 * las cabeceras de las demás secciones nunca salen de la pantalla.
 */
export default function TaskStatusSection({
  title, tareas = [], expanded, onToggle, isMobile, rowProps, shellSx, showStatus = true,
}) {
  if (tareas.length === 0) return null;
  const layout = getTaskStatusSectionSx({ expanded, count: tareas.length });
  return (
    <TaskGroupSection
      title={title}
      count={tareas.length}
      isMobile={isMobile}
      collapsible
      expanded={expanded}
      onToggle={onToggle}
      headerLeading={showStatus ? (
        <Box component="span" sx={{ display: 'inline-flex', visibility: expanded ? 'hidden' : 'visible' }}>
          <TaskStatusIcon tarea={tareas[0]} />
        </Box>
      ) : null}
      shellSx={{ ...layout.shell, ...shellSx }}
      contentSx={layout.content}
    >
      <TaskList floating label={title} tareas={tareas} rowProps={rowProps} />
    </TaskGroupSection>
  );
}
