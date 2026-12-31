import { useId, useState } from 'react';
import { Box, Collapse, IconButton, Typography } from '@mui/material';
import { InfoOutlined as InfoIcon, WarningAmberRounded as WarningIcon } from '@mui/icons-material';
import { FONT_SIZE } from '@shared/tipografia';
import { formatMonto } from './transaccionesPeriodUtils';
import { resumirCobertura } from './avisoCobertura';

/**
 * Aclaraciones de los saldos detrás de un solo ícono: ámbar si algo no cierra, gris si es
 * informativo. El texto aparece al tocarlo. No oculta ni modifica números.
 */
export default function AvisoSalidasCbu({
  cobertura,
  negativos = [],
  alDia = null,
  fuente,
  pesosPorDolares = 0,
  simbolo = '$',
  showValues = true,
}) {
  const [open, setOpen] = useState(false);
  const detalleId = useId();
  const aviso = resumirCobertura(cobertura);
  const lineas = [
    negativos.length > 0 && `${negativos.join(' y ')} en negativo: puede faltar algún movimiento.`,
    negativos.length === 0 && alDia,
    aviso?.titulo,
    Math.round(pesosPorDolares) > 0
      && `El flujo no incluye ${formatMonto(pesosPorDolares, simbolo, showValues)} por venta de dólares.`,
    fuente,
  ].filter(Boolean);
  if (lineas.length === 0) return null;

  const alerta = negativos.length > 0 || aviso?.nivel === 'alerta';
  const Icon = alerta ? WarningIcon : InfoIcon;

  return (
    <Box data-testid="aviso-salidas-cbu">
      {/* A la altura del nombre de la cuenta, donde va el monto cuando está cerrada. */}
      <Box sx={{ position: 'absolute', top: 0, right: 0, height: 28, display: 'flex', alignItems: 'center' }}>
        <IconButton
          size="small"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-controls={detalleId}
          aria-label={alerta ? 'Hay saldos para revisar' : 'Aclaraciones de los saldos'}
          sx={{ color: alerta ? 'warning.main' : 'text.secondary' }}
        >
          <Icon sx={{ fontSize: 18 }} />
        </IconButton>
      </Box>
      <Collapse in={open} timeout={160} id={detalleId}>
        <Box sx={{ px: 0.5, pb: 0.5, color: 'text.secondary' }}>
          {lineas.map((linea) => (
            <Typography key={linea} component="p" sx={{ fontSize: FONT_SIZE.xs, lineHeight: 1.35, m: 0, mb: 0.5 }}>
              {linea}
            </Typography>
          ))}
        </Box>
      </Collapse>
    </Box>
  );
}
