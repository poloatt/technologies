/** "390.000,50" → 390000.5. El punto separa miles salvo que no lo siga un grupo de tres. */
export function parseMontoAr(texto) {
  const limpio = String(texto ?? '').replace(/[\s$]/g, '');
  if (!limpio) return null;
  const normal = limpio.includes(',') || /^\d{1,3}(\.\d{3})+$/.test(limpio)
    ? limpio.replace(/\./g, '').replace(',', '.')
    : limpio;
  return /^\d+(\.\d+)?$/.test(normal) ? Number(normal) : NaN;
}
