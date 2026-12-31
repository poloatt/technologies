import { useState } from 'react';
import { Box, Button, LinearProgress, Typography } from '@mui/material';
import clienteAxios from '@shared/config/axios';
import { FONT_SIZE } from '@shared/tipografia';
import SaldoRealDialog from './SaldoRealDialog';
import { mesDeCarga, urlSaldoReal } from './estadoCarga';

const hora = new Intl.DateTimeFormat('es-AR', {
  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
  timeZone: 'America/Argentina/Buenos_Aires',
});

/** Estado de la primera carga de Mercado Pago y, al terminar, la única pregunta: ¿tenés $X? */
export default function CargaMercadoPago({ vista, saldos, formatear }) {
  const [abierto, setAbierto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const { carga } = saldos;

  if (vista === 'cargando') {
    const mes = mesDeCarga(carga.desde);
    return (
      <Box role="status" sx={{ px: 0.5, pb: 1 }}>
        {!carga.demorada && <LinearProgress aria-hidden sx={{ height: 2, mb: 0.75 }} />}
        <Typography component="p" sx={{ fontSize: FONT_SIZE.sm, color: 'text.secondary', m: 0 }}>
          {carga.demorada
            ? 'Mercado Pago está demorando. Sigue solo.'
            : `Cargando tu historial${mes ? ` · ${mes}` : ''}`}
        </Typography>
      </Box>
    );
  }

  const confirmar = async () => {
    setSaving(true);
    setError('');
    try {
      await clienteAxios.put(urlSaldoReal(carga.conexionId), { dinero: saldos.dineroEnCuenta, confirma: true });
    } catch (err) {
      setError(err?.response?.data?.message || 'No se pudo guardar');
    } finally {
      setSaving(false);
      window.dispatchEvent(new CustomEvent('transaccionesRefreshed'));
    }
  };

  const preguntar = vista === 'preguntar';
  const boton = { minWidth: 0, minHeight: 32, px: 1, py: 0.25, fontSize: FONT_SIZE.sm };
  return (
    <Box sx={{ px: 0.5, pb: 0.75 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: 0.5 }}>
        <Typography
          component="p"
          title={carga.actualizadoEn ? `Actualizado ${hora.format(new Date(carga.actualizadoEn))}` : undefined}
          sx={{ flex: 1, minWidth: 0, fontSize: FONT_SIZE.sm, color: preguntar ? 'text.primary' : 'warning.main', m: 0 }}
        >
          {preguntar
            ? `¿Tenés ${formatear(saldos.dineroEnCuenta)} en Pesos?`
            : `Falta una salida de ${formatear(Math.abs(carga.saldo.diferencia))}`}
        </Typography>
        {preguntar && (
          <Button size="small" sx={boton} disabled={saving} onClick={confirmar}>Sí</Button>
        )}
        <Button size="small" color="inherit" sx={boton} disabled={saving} onClick={() => setAbierto(true)}>
          {preguntar ? 'No' : 'Corregir'}
        </Button>
      </Box>
      {error && (
        <Typography role="alert" sx={{ fontSize: FONT_SIZE.xs, color: 'error.main' }}>{error}</Typography>
      )}
      {abierto && (
        <SaldoRealDialog
          conexionId={carga.conexionId}
          saldos={saldos}
          formatear={formatear}
          onClose={() => setAbierto(false)}
        />
      )}
    </Box>
  );
}
