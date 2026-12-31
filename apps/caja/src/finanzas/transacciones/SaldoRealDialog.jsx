import { useState } from 'react';
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, InputAdornment, TextField } from '@mui/material';
import clienteAxios from '@shared/config/axios';
import { FONT_SIZE, FONT_WEIGHT } from '@shared/tipografia';
import { efectoSaldoReal, urlSaldoReal } from './estadoCarga';
import { parseMontoAr } from './prestamoTotal';

/** Pide el saldo que muestra Mercado Pago. Con eso el servidor fija el saldo inicial. */
export default function SaldoRealDialog({ conexionId, saldos, formatear, onClose }) {
  const [pesos, setPesos] = useState('');
  const [reservas, setReservas] = useState(String(Math.round((saldos.reservado || 0) * 100) / 100).replace('.', ','));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const dinero = parseMontoAr(pesos);
  const reservado = parseMontoAr(reservas) ?? 0;
  const valido = dinero !== null && !Number.isNaN(dinero) && !Number.isNaN(reservado);
  let ayuda = 'Los dos los ves en Mercado Pago';
  if (error) ayuda = error;
  else if (Number.isNaN(dinero) || Number.isNaN(reservado)) ayuda = 'Revisá el monto';
  else if (valido) ayuda = efectoSaldoReal({ dinero, reservado }, saldos, formatear);

  const guardar = async (event) => {
    event.preventDefault();
    if (!valido) return;
    setSaving(true);
    setError('');
    try {
      await clienteAxios.put(urlSaldoReal(conexionId), { dinero, reservado });
      onClose();
      window.dispatchEvent(new CustomEvent('transaccionesRefreshed'));
    } catch (err) {
      setError(err?.response?.data?.message || 'No se pudo guardar');
      setSaving(false);
    }
  };

  const campo = (label, value, onChange, extra = {}) => (
    <TextField
      fullWidth
      size="small"
      margin="dense"
      label={label}
      value={value}
      onChange={(event) => { onChange(event.target.value); setError(''); }}
      inputProps={{ inputMode: 'decimal' }}
      InputProps={{ startAdornment: <InputAdornment position="start">$</InputAdornment> }}
      {...extra}
    />
  );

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
      <DialogTitle sx={{ fontSize: FONT_SIZE.md, fontWeight: FONT_WEIGHT.semibold, pb: 1 }}>¿Cuánto tenés?</DialogTitle>
      <DialogContent>
        {campo('Pesos', pesos, setPesos, { autoFocus: true })}
        {campo('Reservas', reservas, setReservas, { helperText: ayuda, error: Boolean(error) })}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={saving} color="inherit">Cancelar</Button>
        <Button type="submit" disabled={saving || !valido}>Guardar</Button>
      </DialogActions>
    </Dialog>
  );
}
