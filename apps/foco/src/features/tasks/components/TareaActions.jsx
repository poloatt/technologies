import React, { useState } from 'react';
import { Box, IconButton, Tooltip } from '@mui/material';
import { DeleteConfirmDialog } from '@shared/components/common/SystemButtons';
import { taskFormActionButtonSx } from '@shared/components/forms/tareaFormUi';
import { getTareaActions } from './tareaActionList';

/** Barra de acciones de una tarea: todos los iconos del mismo tamaño, repartidos en el ancho. */
export default function TareaActions({ variant = 'full', ...props }) {
  const [confirming, setConfirming] = useState(null);
  const actions = getTareaActions(props);
  const spread = variant === 'full' && actions.length > 4;

  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: spread ? 'space-between' : 'center',
        gap: spread ? 0 : 1,
        maxWidth: 440,
        mx: 'auto',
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
