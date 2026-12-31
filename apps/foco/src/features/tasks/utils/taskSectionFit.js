/** Alto que ocupa como mínimo una sección agrupada y abierta: cabecera y un par de filas. */
export const GROUPED_SECTION_MIN_HEIGHT = 100;

/**
 * Qué secciones agrupar para que la lista quepa en la pantalla. Si todo cabe, ninguna; si no,
 * de la más larga a la más corta y solo las necesarias. Las que no ahorran alto quedan sueltas.
 * @param {{ key: string, count: number }[]} sections
 * @param {{ available: number, rowHeight: number, gap?: number }} sizes En píxeles.
 * @returns {Set<string>} Claves de las secciones a agrupar.
 */
export function getSectionsToGroup(sections, { available, rowHeight, gap = 0 }) {
  const grouped = new Set();
  let total = sections.reduce((sum, { count }) => sum + count * rowHeight, 0);
  const candidates = sections
    .filter(({ count }) => count * rowHeight > GROUPED_SECTION_MIN_HEIGHT + gap)
    .sort((a, b) => b.count - a.count);
  for (const { key, count } of candidates) {
    // 1 px de margen: el alto disponible viene redondeado
    if (total <= available + 1) break;
    grouped.add(key);
    total += GROUPED_SECTION_MIN_HEIGHT + gap - count * rowHeight;
  }
  return grouped;
}
