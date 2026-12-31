import React, { useEffect, useMemo, useState } from 'react';
import {
  Autocomplete,
  Box,
  Checkbox,
  Chip,
  FormControlLabel,
  TextField,
  Typography,
} from '@mui/material';
import { FormWindow } from '@shared/components/forms/tareaFormUi';

export default function ContactoMergeDialog({
  open,
  onClose,
  targetContacto,
  contactos = [],
  onConfirmMerge,
}) {
  const [selectedSources, setSelectedSources] = useState([]);
  const [applyRetroactive, setApplyRetroactive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const targetId = targetContacto?.id || targetContacto?._id;
  const options = useMemo(
    () => contactos.filter((c) => (c.id || c._id) !== targetId),
    [contactos, targetId]
  );

  useEffect(() => {
    if (!open) return;
    setSelectedSources([]);
    setApplyRetroactive(true);
    setError('');
  }, [open, targetId]);

  const handleConfirm = async () => {
    if (!selectedSources.length) {
      setError('Seleccioná al menos un contacto duplicado para fusionar');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onConfirmMerge(
        targetId,
        selectedSources.map((s) => s.id || s._id),
        applyRetroactive
      );
      onClose();
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Error al fusionar contactos');
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormWindow
      open={open}
      compact
      maxWidth="xs"
      title="Fusionar contactos"
      subtitle={`Destino: ${targetContacto?.nombre || ''}`}
      onClose={onClose}
      onSubmit={handleConfirm}
      saveLabel="Fusionar"
      savingLabel="Fusionando…"
      saving={saving}
      disabled={!selectedSources.length}
    >
        <Typography variant="caption" color="text.secondary">
          Los aliases, identificadores de Mercado Pago y movimientos de los contactos seleccionados
          pasarán a «{targetContacto?.nombre}» y los duplicados se eliminarán.
        </Typography>

        {error && (
          <Typography variant="caption" color="error">
            {error}
          </Typography>
        )}

        <Autocomplete
          multiple
          options={options}
          value={selectedSources}
          onChange={(_, value) => setSelectedSources(value)}
          getOptionLabel={(opt) =>
            `${opt.nombre}${opt.transaccionesCount ? ` (${opt.transaccionesCount})` : ''}`
          }
          isOptionEqualToValue={(a, b) => (a.id || a._id) === (b.id || b._id)}
          renderTags={(value, getTagProps) =>
            value.map((opt, index) => {
              const { key, ...tagProps } = getTagProps({ index });
              return (
                <Chip
                  key={key}
                  {...tagProps}
                  size="small"
                  variant="outlined"
                  label={opt.nombre}
                />
              );
            })
          }
          renderInput={(params) => (
            <TextField
              {...params}
              label="Contactos duplicados a absorber"
              placeholder="Buscar contacto..."
            />
          )}
        />

        {Boolean(
          targetContacto?.categoriaDefault ||
          targetContacto?.categoriaIngreso ||
          targetContacto?.categoriaEgreso
        ) && (
          <Box>
            <FormControlLabel
              control={
                <Checkbox
                  size="small"
                  checked={applyRetroactive}
                  onChange={(e) => setApplyRetroactive(e.target.checked)}
                  sx={{ p: 0.4 }}
                />
              }
              label={
                <Typography variant="caption" color="text.secondary">
                  Aplicar la categoría de «{targetContacto?.nombre}» a los movimientos absorbidos
                </Typography>
              }
              sx={{ m: 0 }}
            />
          </Box>
        )}
    </FormWindow>
  );
}
