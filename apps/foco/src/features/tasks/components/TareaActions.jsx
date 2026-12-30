import React, { useState } from 'react';
import { Box, IconButton, Tooltip } from '@mui/material';
import { DeleteConfirmDialog } from '@shared/components/common/SystemButtons';
import { taskFormActionButtonSx } from '@shared/components/forms/tareaFormUi';
import { getTareaActions } from './tareaActionList';

/** Barra de acciones de una tarea: todos los iconos del mismo tamaño. `form`: centrada en el formulario. */
export default function TareaActions({ variant = 'full', ...props }) {
  const [confirming, setConfirming] = useState(null);
  const actions = getTareaActions(props);

  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        ...(variant === 'form' ? { justifyContent: 'center', gap: 1 } : null),
      }}
    >
      {actions.map(({
        key, Icon, label, color, pressed, disabled, confirm, onClick, onFiles,
      }) => (
        <Tooltip key={key} title={label}>
          <Box component="span" sx={{ display: 'inline-flex' }}>
            <IconButton
              component={onFiles ? 'label' : 'button'}
              aria-label={label}
              aria-pressed={pressed}
              disabled={disabled}
              onClick={onFiles ? undefined : () => (confirm ? setConfirming({ onClick }) : onClick())}
              sx={{ ...taskFormActionButtonSx, ...(color ? { color, '&:hover': { color } } : null) }}
            >
              <Icon />
              {onFiles && <input type="file" hidden multiple onChange={onFiles} />}
            </IconButton>
          </Box>
        </Tooltip>
      ))}
      <DeleteConfirmDialog
        open={Boolean(confirming)}
        onClose={() => setConfirming(null)}
        onConfirm={() => {
          confirming?.onClick();
          setConfirming(null);
        }}
        itemName="la tarea"
      />
    </Box>
  );
}
