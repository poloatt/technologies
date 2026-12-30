/** Contorno fino único de la app: hábitos sin marcar e iconos de estado de las tareas. */
import { createElement, useId } from 'react';
import SvgIcon from '@mui/material/SvgIcon';

/** Los glifos outline de MUI son formas rellenas con líneas de 2, en un viewBox de 24. */
const GLYPH_LINE = 2;
/** Línea de un hábito sin marcar, en las mismas unidades: la mitad del original. */
export const THIN_LINE = 1;

const thinIcons = new Map();

/**
 * Versión de un glifo outline con la línea más fina.
 * @param {React.ElementType} Outline
 * @param {number} [line] Grosor en unidades del viewBox. Para que dos iconos de distinto tamaño
 *   se vean igual de finos, multiplicar THIN_LINE por la proporción entre sus tamaños.
 */
export function thinOutline(Outline, line = THIN_LINE) {
  if (!thinIcons.has(line)) thinIcons.set(line, new WeakMap());
  const cache = thinIcons.get(line);
  if (!cache.has(Outline)) {
    const ThinOutlineIcon = (props) => {
      const id = `thin-outline-${useId().replace(/:/g, '')}`;
      return createElement(
        SvgIcon,
        props,
        createElement(
          'mask',
          { id, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: 24, height: 24 },
          createElement(Outline, {
            component: 'g',
            // En línea para ganarle a los estilos que el botón aplica a sus iconos
            style: { fill: '#fff', stroke: '#000', strokeWidth: GLYPH_LINE - line, transform: 'none' },
          }),
        ),
        createElement('rect', { width: 24, height: 24, mask: `url(#${id})` }),
      );
    };
    cache.set(Outline, ThinOutlineIcon);
  }
  return cache.get(Outline);
}
