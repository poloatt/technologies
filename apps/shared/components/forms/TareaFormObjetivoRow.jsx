import React from 'react';
import { Box } from '@mui/material';
import { TareaFormRow } from './tareaFormLayout';
import { TareaFormPillButton, TareaFormPillSelect } from './tareaFormControls';
import { getTaskFormEstadoOptions } from './tareaFormTokens';
import { TareaFormIcons } from './tareaFormIcons';

/** Objetivo y estado a la vista: cada uno se cambia tocándolo, sin desplegar la sección. */
export default function TareaFormObjetivoRow({
  estado = 'PENDIENTE',
  onEstadoChange,
  showEstado = true,
  showObjetivo = true,
  objetivoValue = '',
  onObjetivoChange,
  objetivoOptions = [],
  objetivoLabel,
  onCreateObjetivo,
  errors = {},
}) {
  if (!showEstado && !showObjetivo) return null;

  return (
    <TareaFormRow
      icon={showObjetivo ? TareaFormIcons.objetivo : TareaFormIcons.estado}
      showDivider={false}
      align="center"
    >
      <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 0.75, width: '100%', minWidth: 0 }}>
        {showObjetivo && (
          <Box sx={{ flex: 1, minWidth: 0 }}>
            {typeof onObjetivoChange === 'function' ? (
              <TareaFormPillSelect
                value={objetivoValue}
                onChange={onObjetivoChange}
                options={objetivoOptions}
                emptyLabel="Sin objetivo"
                error={errors.objetivo}
                required
                pillWidth="grow"
                onCreate={onCreateObjetivo}
                createLabel="Nuevo objetivo"
              />
            ) : (
              <TareaFormPillButton variant="solid" disabled>{objetivoLabel}</TareaFormPillButton>
            )}
          </Box>
        )}
        {showEstado && (
          <Box sx={{ flexShrink: 0 }}>
            <TareaFormPillSelect
              value={estado || 'PENDIENTE'}
              onChange={onEstadoChange}
              options={getTaskFormEstadoOptions(estado)}
              showEmptyOption={false}
              pillWidth="auto"
            />
          </Box>
        )}
      </Box>
    </TareaFormRow>
  );
}
