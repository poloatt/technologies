import React from 'react';
import { Box, TextField } from '@mui/material';
import { TareaFormHeaderTitleRow } from './tareaFormLayout';
import { tareaFormTitleFieldSx } from './tareaFormTokens';
import HabitIconPicker from './HabitIconPicker';

/**
 * Título de hábito con selector de icono a la izquierda (estilo Google Calendar).
 */
export default function HabitFormTitleField({
  value,
  onChange,
  icon,
  onIconChange,
  placeholder = 'Nombre del hábito',
  error = false,
  helperText,
  iconError = false,
  required = false,
  autoFocus = false,
  inputRef,
  onKeyDown,
  onBlur,
  disabled = false,
  action = null,
  sx,
}) {
  return (
    <Box>
      <TareaFormHeaderTitleRow
        action={action}
        leading={(
          <HabitIconPicker
            variant="title"
            value={icon}
            onChange={onIconChange}
            error={iconError}
            ariaLabel="Cambiar icono del hábito"
          />
        )}
      >
        <TextField
          variant="standard"
          fullWidth
          placeholder={placeholder}
          value={value || ''}
          onChange={onChange}
          error={error}
          helperText={helperText}
          required={required}
          autoFocus={autoFocus}
          inputRef={inputRef}
          onKeyDown={onKeyDown}
          onBlur={onBlur}
          disabled={disabled}
          sx={{ flex: 1, minWidth: 0, ...tareaFormTitleFieldSx, ...sx }}
        />
      </TareaFormHeaderTitleRow>
    </Box>
  );
}
