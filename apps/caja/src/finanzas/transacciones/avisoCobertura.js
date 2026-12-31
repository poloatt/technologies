const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function dia(value, conAnio = false) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return '';
  const [year, month, day] = date
    .toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' })
    .split('-')
    .map(Number);
  return `${day} ${MESES[month - 1]}${conAnio ? ` ${year}` : ''}`;
}

/**
 * Traduce la cobertura técnica (tramos, reportes) a lo que necesita saber quien mira sus saldos.
 * `nivel`: 'alerta' si falta plata por registrar; 'info' si solo falta confirmar.
 * Devuelve null si no hay nada que avisar.
 */
export function resumirCobertura(cobertura) {
  if (!cobertura?.advertencia) return null;
  const { validadoHasta, validadoDesde, ultimaConciliacion, ancla } = cobertura;
  const detalle = [];
  if (validadoDesde) {
    detalle.push(`Las transferencias anteriores al ${dia(validadoDesde, true)} no están todas confirmadas: el saldo calculado puede diferir del real.`);
  }

  const faltantes = Number(ultimaConciliacion?.faltantes) || 0;
  if (faltantes > 0) {
    return {
      nivel: 'alerta',
      titulo: faltantes === 1
        ? 'Falta registrar 1 transferencia a banco'
        : `Faltan registrar ${faltantes} transferencias a banco`,
      detalle: ['Mercado Pago las informó, pero no están en tus movimientos. Sincronizá para incorporarlas.', ...detalle],
    };
  }
  if (ancla?.ok === false) {
    return {
      nivel: 'alerta',
      titulo: `El saldo calculado no coincide con el real del ${dia(ancla.fecha)}`,
      detalle,
    };
  }
  if (!validadoHasta) {
    return {
      nivel: 'alerta',
      titulo: 'Transferencias a banco sin confirmar',
      detalle: ['Se confirman al sincronizar con Mercado Pago.'],
    };
  }
  return {
    nivel: 'info',
    titulo: `Transferencias a banco confirmadas hasta el ${dia(validadoHasta)}`,
    detalle: ['Las posteriores se confirman en la próxima sincronización.', ...detalle],
  };
}
