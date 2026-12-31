import React from 'react';
import { Box, IconButton, Typography } from '@mui/material';
import { TareaFormSectionLabel } from '@shared/components/forms/tareaFormUi';

/** Categorías como iconos; el nombre de la elegida va en la etiqueta. */
export default function CategoriaPicker({ categorias, value, onChange, error }) {
  return (
    <Box>
      <TareaFormSectionLabel>{value ? `Categoría · ${value}` : 'Categoría'}</TareaFormSectionLabel>
      <Box
        role="group"
        aria-label="Categoría"
        sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(5, 1fr)', sm: 'repeat(8, 1fr)' }, gap: 0.5 }}
      >
        {categorias.map(({ valor, color, Icon }) => {
          const selected = value === valor;
          return (
            <IconButton
              key={valor}
              onClick={() => onChange(valor)}
              title={valor}
              aria-label={valor}
              aria-pressed={selected}
              sx={{
                borderRadius: 1,
                color: selected ? color : 'text.secondary',
                bgcolor: selected ? 'action.selected' : 'transparent',
                '&:hover': { color, bgcolor: 'action.hover' },
              }}
            >
              <Icon sx={{ fontSize: 20 }} />
            </IconButton>
          );
        })}
      </Box>
      {error ? <Typography variant="caption" color="error">{error}</Typography> : null}
    </Box>
  );
}
