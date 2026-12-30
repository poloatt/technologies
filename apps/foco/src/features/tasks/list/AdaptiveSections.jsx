import React, { useLayoutEffect, useRef, useState } from 'react';
import { Box } from '@mui/material';
import { TaskList } from '@shared/components/tasks';
import { getSectionsToGroup } from '@shared/utils/taskSectionFit';

/** Hasta medir una fila real. */
const DEFAULT_ROW_HEIGHT = 32;

/**
 * Columna de tareas y eventos en una lista corrida. Solo si no cabe en la pantalla se agrupan
 * sus secciones más largas, con `renderGrouped(section)`; las demás siguen sueltas.
 * `sections`: [{ key, title, items, rowProps, atBottom }]. Desde la primera con `atBottom`, van
 * contra el borde inferior de la columna si sobra lugar. `children` va al final.
 */
export default function AdaptiveSections({ sections, renderGrouped, gap, sx, children }) {
  const columnRef = useRef(null);
  const [sizes, setSizes] = useState({ available: Infinity, rowHeight: DEFAULT_ROW_HEIGHT });

  const visible = sections.filter(({ items }) => items.length > 0);
  const firstAtBottom = visible.findIndex(({ atBottom }) => atBottom);
  const contentKey = visible.map(({ key, items }) => `${key}:${items.length}`).join('|');

  // Agrupar cambia qué filas hay a la vista. Por eso su altura se mide solo cuando cambia el
  // contenido, nunca por haber agrupado: si no, medir y agrupar se realimentan sin fin.
  useLayoutEffect(() => {
    const heights = [...columnRef.current.querySelectorAll('tbody tr')]
      .map((row) => row.getBoundingClientRect().height)
      .filter((height) => height > 0);
    if (heights.length === 0) return;
    const rowHeight = heights.reduce((sum, height) => sum + height, 0) / heights.length;
    setSizes((prev) => ({ ...prev, rowHeight }));
  }, [contentKey]);

  useLayoutEffect(() => {
    const column = columnRef.current;
    const updateAvailable = () => {
      const available = column.clientHeight;
      if (available > 0) setSizes((prev) => (prev.available === available ? prev : { ...prev, available }));
    };
    updateAvailable();
    const observer = new ResizeObserver(updateAvailable);
    observer.observe(column);
    return () => observer.disconnect();
  }, []);

  const grouped = getSectionsToGroup(
    visible.map(({ key, items }) => ({ key, count: items.length })),
    { ...sizes, gap },
  );

  return (
    <Box ref={columnRef} sx={{ ...sx, display: 'flex', flexDirection: 'column' }}>
      {visible.map((section, index) => {
        const isGrouped = grouped.has(section.key);
        const touchesGroup = isGrouped || grouped.has(visible[index - 1]?.key);
        const separation = index > 0 && touchesGroup ? `${gap}px` : 0;
        return (
          <Box
            key={section.key}
            sx={{
              // El margen automático se lleva el espacio libre; la separación pasa a ser relleno
              ...(index === firstAtBottom ? { mt: 'auto', pt: separation } : { mt: separation }),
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
