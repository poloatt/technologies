import { useState } from 'react';
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, InputAdornment, TextField } from '@mui/material';
import clienteAxios from '@shared/config/axios';
import { FONT_SIZE, FONT_WEIGHT } from '@shared/tipografia';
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

  const guardar = async (event) => {
    event.preventDefault();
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
    <Dialog
      open
      onClose={saving ? undefined : onClose}
      maxWidth="xs"
      fullWidth
      PaperProps={{
        component: 'form',
        onSubmit: guardar,
        elevation: 0,
        sx: { borderRadius: 0, border: '1px solid', borderColor: 'divider', bgcolor: 'background.default', backgroundImage: 'none' },
      }}
    >
      <DialogTitle sx={{ fontSize: FONT_SIZE.md, fontWeight: FONT_WEIGHT.semibold, pb: 1 }}>{titulo}</DialogTitle>
      <DialogContent>
        <TextField
          autoFocus
          fullWidth
          size="small"
          margin="dense"
          label="Total a devolver"
          value={texto}
          onChange={(event) => { setTexto(event.target.value); setError(''); }}
          error={Boolean(error) || !valido}
          helperText={ayuda}
          inputProps={{ inputMode: 'decimal' }}
          InputProps={{ startAdornment: <InputAdornment position="start">{simbolo}</InputAdornment> }}
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={saving} color="inherit">Cancelar</Button>
        <Button type="submit" disabled={saving || !valido}>Guardar</Button>
      </DialogActions>
    </Dialog>
  );
}
