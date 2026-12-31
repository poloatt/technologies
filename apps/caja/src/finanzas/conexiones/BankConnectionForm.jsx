import React, { useState, useEffect, useCallback } from 'react';
import {
  Box, Button, FormControl, IconButton, InputLabel, MenuItem, Select, TextField, Typography,
} from '@mui/material';
import {
  AccountBalanceOutlined as BancoIcon,
  AccountBalanceWalletOutlined as BilleteraIcon,
  ArrowBack as ArrowBackIcon,
} from '@mui/icons-material';
import { EmergentWindow } from '@shared/components/common';
import { FormWindow } from '@shared/components/forms/tareaFormUi';
import { useSnackbar } from 'notistack';
import MercadoPagoConnectButton from './MercadoPagoConnectButton';
import GoogleWalletConnectButton from './GoogleWalletConnectButton';
import UalaConnectButton from './UalaConnectButton';
import WiseConnectButton from './WiseConnectButton';

const TIPOS_CUENTA = [
  { value: 'BANCO', label: 'Cuenta bancaria', Icon: BancoIcon },
  { value: 'BILLETERA', label: 'Billetera digital', Icon: BilleteraIcon },
];

const BankConnectionForm = ({ 
  open, 
  onClose, 
  onSubmit,
  initialData = {},
  isEditing = false 
}) => {
  const [formData, setFormData] = useState({
    nombre: initialData.nombre || '',
    numero: initialData.numero || '',
    tipo: initialData.tipo || 'BANCO'
  });
  const [errors, setErrors] = useState({});
  const [isSaving, setIsSaving] = useState(false);
  const [tipoCuenta, setTipoCuenta] = useState(null);
  const { enqueueSnackbar } = useSnackbar();

  // Efecto para reiniciar el formulario cuando se abre
  useEffect(() => {
    if (open) {
      setFormData({
        nombre: initialData.nombre || '',
        numero: initialData.numero || '',
        tipo: initialData.tipo || 'BANCO'
      });
      setErrors({});
      // setTipoCuenta(null); // <-- Quitado para no resetear el paso
    }
  }, [open, initialData]);

  const handleChange = useCallback((name, value) => {
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
    
    if (errors[name]) {
      setErrors(prev => ({ ...prev, [name]: null }));
    }
  }, [errors]);

  const validateForm = () => {
    const newErrors = {};
    if (!formData.nombre?.trim()) newErrors.nombre = 'El nombre es requerido';
    if (!formData.numero?.trim()) newErrors.numero = 'El número de cuenta es requerido';
    if (!formData.tipo) newErrors.tipo = 'Seleccione el tipo de cuenta';

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (event) => {
    if (event) event.preventDefault();
    if (!validateForm()) return;

    setIsSaving(true);
    try {
      await onSubmit(formData);
      enqueueSnackbar('Cuenta creada exitosamente', { variant: 'success' });
      onClose();
    } catch (error) {
      console.error('Error al guardar:', error);
      enqueueSnackbar(
        error.response?.data?.message || error.message || 'Error al guardar', 
        { variant: 'error' }
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleClose = useCallback(() => {
    if (!isSaving) {
      onClose();
    }
  }, [isSaving, onClose]);

  const handleBack = useCallback(() => {
    setTipoCuenta(null);
  }, []);

  const title = isEditing ? 'Editar cuenta' : 'Nueva cuenta';
  const backAction = (
    <IconButton onClick={handleBack} size="small" aria-label="Atrás" title="Atrás" sx={{ color: 'text.secondary' }}>
      <ArrowBackIcon fontSize="small" />
    </IconButton>
  );

  if (tipoCuenta === 'BANCO') {
    return (
      <FormWindow
        open={open}
        onClose={handleClose}
        onSubmit={handleSubmit}
        title={title}
        subtitle="Cuenta bancaria"
        headerActions={backAction}
        saveLabel={isEditing ? 'Actualizar' : 'Crear'}
        saving={isSaving}
      >
        <TextField
          fullWidth
          label="Nombre de la cuenta"
          value={formData.nombre}
          onChange={(e) => handleChange('nombre', e.target.value)}
          error={!!errors.nombre}
          helperText={errors.nombre}
        />
        <TextField
          fullWidth
          label="Número de cuenta"
          value={formData.numero}
          onChange={(e) => handleChange('numero', e.target.value)}
          error={!!errors.numero}
          helperText={errors.numero}
        />
        <FormControl fullWidth error={!!errors.tipo}>
          <InputLabel id="cuenta-tipo">Tipo</InputLabel>
          <Select labelId="cuenta-tipo" value={formData.tipo} onChange={(e) => handleChange('tipo', e.target.value)}>
            <MenuItem value="BANCO">Cuenta bancaria</MenuItem>
            <MenuItem value="EFECTIVO">Efectivo</MenuItem>
            <MenuItem value="OTRO">Otro</MenuItem>
          </Select>
        </FormControl>
      </FormWindow>
    );
  }

  return (
    <EmergentWindow
      open={open}
      onClose={handleClose}
      title={title}
      subtitle={tipoCuenta ? 'Billetera digital' : null}
      headerActions={tipoCuenta ? backAction : null}
    >
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, p: 2 }}>
        <Typography variant="body2" color="text.secondary">
          {tipoCuenta ? 'Elegí tu billetera para conectar' : '¿Qué tipo de cuenta querés agregar?'}
        </Typography>
        {tipoCuenta ? (
          <>
            <MercadoPagoConnectButton
              onSuccess={handleClose}
              onError={(err) => console.error('Error MercadoPago:', err)}
              fullWidth
            />
            <GoogleWalletConnectButton onSuccess={handleClose} onError={() => {}} fullWidth />
            <UalaConnectButton onSuccess={handleClose} onError={() => {}} fullWidth />
            <WiseConnectButton onSuccess={handleClose} onError={() => {}} fullWidth />
          </>
        ) : TIPOS_CUENTA.map(({ value, label, Icon }) => (
          <Button
            key={value}
            onClick={() => setTipoCuenta(value)}
            startIcon={<Icon />}
            color="inherit"
            sx={{
              justifyContent: 'flex-start', px: 2, py: 1.5, border: 1, borderColor: 'divider', borderRadius: 1,
              '&:hover': { bgcolor: 'action.hover' },
            }}
          >
            {label}
          </Button>
        ))}
      </Box>
    </EmergentWindow>
  );
};

export default BankConnectionForm; 