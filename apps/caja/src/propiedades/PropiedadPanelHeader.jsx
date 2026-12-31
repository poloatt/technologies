import React from 'react';
import { TextField } from '@mui/material';
import {
  TareaFormHeader,
  TaskTipoChips,
  tareaFormTitleFieldSx,
} from '@shared/components/forms/tareaFormUi';
import { PROPIEDAD_TIPOS } from './propiedadConstants';
import PropiedadEstadoChip from './PropiedadEstadoChip';

export default function PropiedadPanelHeader({
  mode = 'edit',
  data,
  errors = {},
  onTipoChange,
  onAliasChange,
}) {
  const isEdit = mode === 'edit';

  return (
    <TareaFormHeader>
      <TaskTipoChips
        value={data?.tipo || 'CASA'}
        onChange={isEdit ? onTipoChange : () => {}}
        options={PROPIEDAD_TIPOS}
        sx={{
          mb: 1.5,
          ...(isEdit ? null : { pointerEvents: 'none', opacity: 0.92 }),
        }}
      />

      {isEdit ? (
        <TextField
          variant="standard"
          fullWidth
          placeholder="Alias de la propiedad"
          value={data?.alias || ''}
          onChange={onAliasChange}
          error={!!errors.alias}
          helperText={errors.alias}
          required
          autoFocus
          sx={tareaFormTitleFieldSx}
        />
      ) : (
        data?.estado ? <PropiedadEstadoChip estado={data.estado} /> : null
      )}
    </TareaFormHeader>
  );
}
