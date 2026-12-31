import { useState } from 'react';
import { Box, Button, Typography } from '@mui/material';
import clienteAxios from '@shared/config/axios';
import { FONT_SIZE } from '@shared/tipografia';
import { textoProblema } from './estadoCarga';

/** Un aviso del control por vez, con su salida. Al resolverlo aparece el siguiente. */
export default function ControlMercadoPago({ control, formatear }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [problema] = control.problemas;
  const resto = control.problemas.length - 1;

  const resolver = async (accion) => {
    setSaving(true);
    setError('');
    try {
      await clienteAxios.put(`/api/bankconnections/mercadopago/control/${control.conexionId}`, { clave: problema.clave, accion });
    } catch (err) {
      setError(err?.response?.data?.message || 'No se pudo guardar');
    } finally {
      setSaving(false);
      window.dispatchEvent(new CustomEvent('transaccionesRefreshed'));
    }
  };

  const boton = { minWidth: 0, minHeight: 32, px: 1, py: 0.25, fontSize: FONT_SIZE.sm };
  return (
    <Box sx={{ px: 0.5, pb: 0.75 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: 0.5 }}>
        <Typography component="p" sx={{ flex: 1, minWidth: 0, fontSize: FONT_SIZE.sm, color: 'warning.main', m: 0 }}>
          {textoProblema(problema, formatear)}
          {resto > 0 && (
            <Box component="span" sx={{ color: 'text.secondary' }} title={`${resto} más para revisar`}>{` +${resto}`}</Box>
          )}
        </Typography>
        {problema.tipo === 'REPETIDO' && (
          <Button size="small" sx={boton} disabled={saving} onClick={() => resolver('quitar')}>Quitar</Button>
        )}
        <Button size="small" color="inherit" sx={boton} disabled={saving} onClick={() => resolver('descartar')}>
          Está bien
        </Button>
      </Box>
      {error && (
        <Typography role="alert" sx={{ fontSize: FONT_SIZE.xs, color: 'error.main' }}>{error}</Typography>
      )}
    </Box>
  );
}
