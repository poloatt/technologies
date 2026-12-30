import React, { useLayoutEffect, useRef, useState } from 'react';
import { Box } from '@mui/material';
import { TaskList } from '@shared/components/tasks';
import { getSectionsToGroup } from '@shared/utils/taskSectionFit';

/** Hasta medir una fila real. */
const DEFAULT_ROW_HEIGHT = 32;

/**
 * Columna de tareas y eventos en una lista corrida. Solo si no cabe en la pantalla se agrupan
 * sus secciones más largas, con `renderGrouped(section)`; las demás siguen sueltas.
 * `sections`: [{ key, title, items, rowProps }]. `children` va al final.
 */
export default function AdaptiveSections({ sections, renderGrouped, gap, sx, children }) {
  const columnRef = useRef(null);
  const [sizes, setSizes] = useState({ available: Infinity, rowHeight: DEFAULT_ROW_HEIGHT });

  const measure = () => {
    const column = columnRef.current;
    if (!column?.clientHeight) return;
    const available = column.clientHeight;
    const row = column.querySelector('tbody tr')?.getBoundingClientRect().height;
    setSizes((prev) => {
      const rowHeight = row || prev.rowHeight;
      return prev.available === available && prev.rowHeight === rowHeight ? prev : { available, rowHeight };
    });
  };

  // En cada render: la altura de fila solo se conoce cuando hay alguna a la vista
  useLayoutEffect(measure);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(measure);
    observer.observe(columnRef.current);
    return () => observer.disconnect();
  }, []);

  const visible = sections.filter(({ items }) => items.length > 0);
  const grouped = getSectionsToGroup(
    visible.map(({ key, items }) => ({ key, count: items.length })),
    { ...sizes, gap },
  );

  return (
    <Box ref={columnRef} sx={{ ...sx, display: 'flex', flexDirection: 'column' }}>
      {visible.map((section, index) => {
        const isGrouped = grouped.has(section.key);
        const touchesGroup = isGrouped || grouped.has(visible[index - 1]?.key);
        return (
          <Box
            key={section.key}
            sx={{
              mt: index > 0 && touchesGroup ? `${gap}px` : 0,
              // Agrupada, cede alto y desplaza sus filas por dentro
              ...(isGrouped
                ? { display: 'flex', flexDirection: 'column', minHeight: 0, flexShrink: 1 }
                : { flexShrink: 0 }),
            }}
          >
            {isGrouped ? renderGrouped(section) : (
              <TaskList floating label={section.title} tareas={section.items} rowProps={section.rowProps} />
            )}
          </Box>
        );
      })}
      {children}
    </Box>
  );
}
