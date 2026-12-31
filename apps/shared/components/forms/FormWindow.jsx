import React, { useRef } from 'react';
import { Box, LinearProgress, ThemeProvider } from '@mui/material';
import EmergentWindow from '../common/EmergentWindow';
import { TareaFormFooter } from './tareaFormLayout';
import {
  TASK_FORM_BODY_FONT_SIZE,
  TASK_FORM_CAPTION_FONT_SIZE,
  TASK_FORM_HORIZONTAL_PX,
} from './tareaFormTokens';

/**
 * Todo campo de MUI dentro de la ventana sale como en Foco: una línea abajo, sin caja, etiqueta arriba.
 * El tema de la app ajusta estos componentes para campos con caja: aquí se reemplaza, no se suma.
 */
const withFormFields = (theme) => ({
  ...theme,
  components: {
    ...theme.components,
    MuiTextField: { defaultProps: { variant: 'standard' } },
    MuiFormControl: { defaultProps: { variant: 'standard' } },
    MuiSelect: { defaultProps: { variant: 'standard' } },
    MuiInputLabel: {
      defaultProps: { shrink: true },
      styleOverrides: {
        root: { fontSize: TASK_FORM_CAPTION_FONT_SIZE, transform: 'none', transition: 'none' },
      },
    },
    MuiInputAdornment: { styleOverrides: { root: { height: 'auto' } } },
    MuiInput: {
      styleOverrides: {
        root: { fontSize: TASK_FORM_BODY_FONT_SIZE, 'label + &': { marginTop: 18 } },
        // El calendario del navegador dibuja su ícono negro si no sabe que el fondo es oscuro
        input: { colorScheme: theme.palette.mode },
        underline: {
          '&:before': { borderBottomColor: theme.palette.divider },
          '&:hover:not(.Mui-disabled):before': { borderBottomWidth: 1, borderBottomColor: 'rgba(255, 255, 255, 0.25)' },
          '&:after': { borderBottomWidth: 1 },
        },
      },
    },
  },
});

/** Aplica los campos de Foco a un formulario que no va en `FormWindow`. */
export function FormFieldsProvider({ children }) {
  return <ThemeProvider theme={withFormFields}>{children}</ThemeProvider>;
}

/**
 * Ventana con formulario: la de Foco (`EmergentWindow`), sus campos y su pie.
 * Mientras guarda no se cierra. Enter en un campo guarda, igual que el botón.
 */
export default function FormWindow({
  open,
  onClose,
  onSubmit,
  saveLabel = 'Guardar',
  savingLabel = 'Guardando…',
  cancelLabel = 'Cancelar',
  saving = false,
  /** Trabaja sin bloquear: solo muestra la barra. */
  loading = false,
  disabled = false,
  /** Usa la validación del navegador (`required`, `type="email"`). */
  nativeValidation = false,
  bodySx,
  children,
  ...windowProps
}) {
  const formRef = useRef(null);
  const handleSubmit = (event) => {
    event.preventDefault();
    // Una ventana abierta desde otra comparte el árbol de React: su envío no debe llegar a la de atrás
    event.stopPropagation();
    if (!saving && !disabled) onSubmit?.(event);
  };

  return (
    <EmergentWindow
      open={open}
      onClose={saving ? undefined : onClose}
      footer={(
        <TareaFormFooter
          pinned
          onSave={() => formRef.current?.requestSubmit()}
          saveLabel={saving ? savingLabel : saveLabel}
          saving={saving}
          disabled={disabled}
          showCancel={!saving}
          onCancel={onClose}
          cancelLabel={cancelLabel}
        />
      )}
      {...windowProps}
    >
      <Box sx={{ height: 2 }}>{saving || loading ? <LinearProgress sx={{ height: 2 }} /> : null}</Box>
      <FormFieldsProvider>
        <Box
          component="form"
          ref={formRef}
          onSubmit={handleSubmit}
          noValidate={!nativeValidation}
          sx={{
            display: 'flex', flexDirection: 'column', gap: 2, px: TASK_FORM_HORIZONTAL_PX, py: 1.5, ...bodySx,
          }}
        >
          {children}
          {/* Sin un botón de envío, Enter no guarda cuando hay más de un campo */}
          <button type="submit" disabled={saving || disabled} style={{ display: 'none' }} aria-hidden="true" tabIndex={-1} />
        </Box>
      </FormFieldsProvider>
    </EmergentWindow>
  );
}
