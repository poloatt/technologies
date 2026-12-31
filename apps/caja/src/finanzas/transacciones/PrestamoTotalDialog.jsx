import { useState } from 'react';
import { InputAdornment, TextField } from '@mui/material';
import { FormWindow } from '@shared/components/forms/tareaFormUi';
import clienteAxios from '@shared/config/axios';
import { parseMontoAr } from './prestamoTotal';

/** Carga el total a devolver de un préstamo: Mercado Pago no informa el interés. */
export default function PrestamoTotalDialog({ prestamo, titulo, simbolo = '$', formatear, onClose }) {
  const [texto, setTexto] = useState(prestamo.total ? String(prestamo.total).replace('.', ',') : '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const total = parseMontoAr(texto);
  const valido = total === null || total >= prestamo.capital;
  let ayuda = 'Lo ves en Mercado Pago';
  if (error) ayuda = error;
  else if (total !== null && !valido) ayuda = `Mínimo ${formatear(prestamo.capital)}`;
  else if (total !== null) ayuda = `Interés ${formatear(total - prestamo.capital)}`;

  const guardar = async () => {
    if (!valido) return;
    setSaving(true);
    setError('');
    try {
      await clienteAxios.put(`/api/transacciones/${prestamo.id}/prestamo`, { total });
      window.dispatchEvent(new CustomEvent('transaccionesRefreshed'));
      onClose();
    } catch (err) {
      setError(err?.response?.data?.error || 'No se pudo guardar');
      setSaving(false);
    }
  };

  return (
    <FormWindow
      open
      compact
      maxWidth="xs"
      title={titulo}
      onClose={onClose}
      onSubmit={guardar}
      saving={saving}
      disabled={!valido}
    >
        <TextField
          autoFocus
          fullWidth
          label="Total a devolver"
          value={texto}
          onChange={(event) => { setTexto(event.target.value); setError(''); }}
          error={Boolean(error) || !valido}
          helperText={ayuda}
          inputProps={{ inputMode: 'decimal' }}
          InputProps={{ startAdornment: <InputAdornment position="start">{simbolo}</InputAdornment> }}
        />
    </FormWindow>
  );
}
