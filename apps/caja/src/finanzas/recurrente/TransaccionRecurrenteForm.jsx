import React, { useState, useEffect } from 'react';
import {
  Autocomplete,
  Box,
  FormControl,
  InputAdornment,
  InputLabel,
  MenuItem,
  Select,
  TextField,
  Typography,
} from '@mui/material';
import {
  AccountBalanceOutlined as CuentaIcon,
  AutorenewOutlined as RecurrenteIcon,
  CalendarTodayOutlined as FechaIcon,
  HomeOutlined as PropiedadIcon,
  PaymentsOutlined as MontoIcon,
} from '@mui/icons-material';
import {
  FormWindow,
  TareaFormRow,
  TareaFormSwitch,
  TareaFormTipoSelector,
  TareaFormTitleField,
} from '@shared/components/forms/tareaFormUi';
import { CommonDate } from '@shared/components/common/CommonDate';
import clienteAxios from '@shared/config/axios';
import CategoriaPicker from '../transacciones/CategoriaPicker';
import { getCategoriasPorTipo } from '../transacciones/categoriasConstants';

const TIPO_OPTIONS = [
  { value: 'INGRESO', label: 'Ingreso' },
  { value: 'EGRESO', label: 'Egreso' },
];

const CATEGORIAS = getCategoriasPorTipo('EGRESO');

const TransaccionRecurrenteForm = ({
  open,
  onClose,
  onSubmit,
  initialData = {},
  relatedData = {},
  isEditing = false,
  onSwitchToSimple
}) => {
  const [formData, setFormData] = useState({
    descripcion: '',
    monto: '',
    cuenta: '',
    tipo: 'INGRESO',
    categoria: '',
    frecuencia: 'MENSUAL',
    diaDelMes: '1',
    fechaInicio: new Date().toISOString().split('T')[0],
    fechaFin: null,
    propiedad: '',
    estado: 'ACTIVO',
    ...initialData
  });

  const [errors, setErrors] = useState({});
  const [selectedCuenta, setSelectedCuenta] = useState(null);
  const [selectedPropiedad, setSelectedPropiedad] = useState(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setFormData({
        descripcion: '',
        monto: '',
        cuenta: '',
        tipo: 'INGRESO',
        categoria: '',
        frecuencia: 'MENSUAL',
        diaDelMes: '1',
        fechaInicio: new Date().toISOString().split('T')[0],
        fechaFin: null,
        propiedad: '',
        estado: 'ACTIVO',
        ...initialData
      });
      
      if (initialData?.cuenta && relatedData?.cuentas) {
        const cuenta = relatedData.cuentas.find(c => 
          c._id === (typeof initialData.cuenta === 'object' ? initialData.cuenta._id : initialData.cuenta)
        );
        setSelectedCuenta(cuenta || null);
      }

      if (initialData?.propiedad && relatedData?.propiedades) {
        const propiedad = relatedData.propiedades.find(p => 
          p._id === (typeof initialData.propiedad === 'object' ? initialData.propiedad._id : initialData.propiedad)
        );
        setSelectedPropiedad(propiedad || null);
      }
    }
  }, [open, initialData, relatedData]);

  const handleChange = (field, value) => {
    setFormData(prev => ({
      ...prev,
      [field]: value
    }));
    
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: null }));
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!validateForm()) return;

    setIsSaving(true);
    try {
      const dataToSubmit = {
        ...formData,
        monto: parseFloat(formData.monto),
        cuenta: selectedCuenta?._id || selectedCuenta?.id || formData.cuenta,
        propiedad: selectedPropiedad?._id || selectedPropiedad?.id || formData.propiedad,
        diaDelMes: parseInt(formData.diaDelMes)
      };

      if (isEditing) {
        await clienteAxios.put(`/api/transaccionesrecurrentes/${initialData._id}`, dataToSubmit);
      } else {
        await onSubmit(dataToSubmit);
      }
    } catch (error) {
      console.error('Error al guardar:', error);
      setErrors(prev => ({
        ...prev,
        submit: error.message || 'Error al guardar la transacción recurrente'
      }));
    } finally {
      setIsSaving(false);
    }
  };

  const validateForm = () => {
    const newErrors = {};
    if (!formData.tipo) newErrors.tipo = 'Seleccione el tipo';
    if (!formData.monto || parseFloat(formData.monto) <= 0) {
      newErrors.monto = 'El monto debe ser mayor a 0';
    }
    if (!formData.descripcion) newErrors.descripcion = 'Ingrese una descripción';
    if (!formData.categoria) newErrors.categoria = 'Seleccione una categoría';
    if (!selectedCuenta) newErrors.cuenta = 'Seleccione una cuenta';
    if (!formData.frecuencia) newErrors.frecuencia = 'Seleccione la frecuencia';
    if (!formData.diaDelMes || parseInt(formData.diaDelMes) < 1 || parseInt(formData.diaDelMes) > 31) {
      newErrors.diaDelMes = 'El día debe estar entre 1 y 31';
    }
    if (!formData.fechaInicio) newErrors.fechaInicio = 'Seleccione la fecha de inicio';

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSwitchToSimple = () => {
    if (onSwitchToSimple) {
      onSwitchToSimple({
        ...formData,
        fecha: formData.fechaInicio,
        cuenta: selectedCuenta?._id || selectedCuenta?.id || formData.cuenta
      });
    }
  };

  return (
    <FormWindow
      open={open}
      onClose={onClose}
      onSubmit={handleSubmit}
      title={isEditing ? 'Editar transacción recurrente' : 'Nueva transacción recurrente'}
      saveLabel={isEditing ? 'Actualizar' : 'Guardar'}
      saving={isSaving}
      bodySx={{ gap: 0.5 }}
    >
      <TareaFormTipoSelector
        value={formData.tipo}
        options={TIPO_OPTIONS}
        onChange={(value) => handleChange('tipo', value)}
        sx={{ mb: 1 }}
      />

      <TareaFormTitleField
        value={formData.descripcion}
        onChange={(e) => handleChange('descripcion', e.target.value)}
        placeholder="Agregar descripción"
        error={!!errors.descripcion}
        helperText={errors.descripcion}
        inputProps={{ 'aria-label': 'Descripción' }}
      />

      <TareaFormRow icon={MontoIcon}>
        <TextField
          fullWidth
          label="Monto"
          value={formData.monto}
          onChange={(e) => handleChange('monto', e.target.value)}
          error={!!errors.monto}
          helperText={errors.monto}
          inputProps={{ inputMode: 'decimal' }}
          InputProps={{
            startAdornment: selectedCuenta?.moneda && (
              <InputAdornment position="start">{selectedCuenta.moneda.simbolo}</InputAdornment>
            ),
          }}
        />
      </TareaFormRow>

      <TareaFormRow icon={CuentaIcon}>
        <Autocomplete
          value={selectedCuenta}
          onChange={(_, newValue) => {
            setSelectedCuenta(newValue);
            handleChange('cuenta', newValue?._id || newValue?.id || '');
          }}
          options={relatedData?.cuentas || []}
          getOptionLabel={(option) => `${option?.nombre || ''} - ${option?.tipo || ''}`}
          renderInput={(params) => (
            <TextField {...params} label="Cuenta" error={!!errors.cuenta} helperText={errors.cuenta} />
          )}
        />
      </TareaFormRow>

      <CategoriaPicker
        categorias={CATEGORIAS}
        value={formData.categoria}
        onChange={(valor) => handleChange('categoria', valor)}
        error={errors.categoria}
      />

      {onSwitchToSimple && (
        <TareaFormRow icon={RecurrenteIcon} align="center">
          <TareaFormSwitch
            checked
            onChange={handleSwitchToSimple}
            label="Recurrente"
            sx={{ width: '100%', justifyContent: 'space-between' }}
          />
        </TareaFormRow>
      )}

      <TareaFormRow icon={onSwitchToSimple ? null : RecurrenteIcon}>
        <Box sx={{ display: 'flex', gap: 2 }}>
          <FormControl fullWidth error={!!errors.frecuencia}>
            <InputLabel id="recurrente-frecuencia">Frecuencia</InputLabel>
            <Select
              labelId="recurrente-frecuencia"
              value={formData.frecuencia}
              onChange={(e) => handleChange('frecuencia', e.target.value)}
            >
              <MenuItem value="MENSUAL">Mensual</MenuItem>
              <MenuItem value="TRIMESTRAL">Trimestral</MenuItem>
              <MenuItem value="SEMESTRAL">Semestral</MenuItem>
              <MenuItem value="ANUAL">Anual</MenuItem>
            </Select>
          </FormControl>
          <TextField
            fullWidth
            label="Día del mes"
            type="number"
            value={formData.diaDelMes}
            onChange={(e) => handleChange('diaDelMes', e.target.value)}
            error={!!errors.diaDelMes}
            helperText={errors.diaDelMes}
            inputProps={{ min: 1, max: 31 }}
          />
        </Box>
      </TareaFormRow>

      <TareaFormRow icon={FechaIcon}>
        <Box sx={{ display: 'flex', gap: 2 }}>
          <CommonDate
            label="Fecha de inicio"
            value={formData.fechaInicio ? new Date(formData.fechaInicio) : null}
            onChange={(newValue) => handleChange('fechaInicio', newValue?.toISOString().split('T')[0])}
            error={!!errors.fechaInicio}
            helperText={errors.fechaInicio}
          />
          <CommonDate
            label="Fecha de fin (opcional)"
            value={formData.fechaFin ? new Date(formData.fechaFin) : null}
            onChange={(newValue) => handleChange('fechaFin', newValue?.toISOString().split('T')[0])}
            minDate={formData.fechaInicio ? new Date(formData.fechaInicio) : null}
          />
        </Box>
      </TareaFormRow>

      {relatedData?.propiedades?.length > 0 && (
        <TareaFormRow icon={PropiedadIcon}>
          <Autocomplete
            value={selectedPropiedad}
            onChange={(_, newValue) => {
              setSelectedPropiedad(newValue);
              handleChange('propiedad', newValue?._id || newValue?.id || '');
            }}
            options={relatedData.propiedades}
            getOptionLabel={(option) => option?.titulo || ''}
            renderInput={(params) => <TextField {...params} label="Propiedad (opcional)" />}
          />
        </TareaFormRow>
      )}

      {errors.submit ? <Typography variant="caption" color="error">{errors.submit}</Typography> : null}
    </FormWindow>
  );
};

export default TransaccionRecurrenteForm; 