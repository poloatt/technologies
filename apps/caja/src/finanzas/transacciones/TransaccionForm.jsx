import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Autocomplete, Box, InputAdornment, TextField, Typography } from '@mui/material';
import {
  AccountBalanceOutlined as CuentaIcon,
  AutorenewOutlined as RecurrenteIcon,
  CalendarTodayOutlined as FechaIcon,
  CheckCircleOutlined as EstadoIcon,
  PaymentsOutlined as MontoIcon,
  PersonOutlined as ContactoIcon,
} from '@mui/icons-material';
import {
  FormWindow,
  TareaFormRow,
  TareaFormSwitch,
  TareaFormTipoSelector,
  TareaFormTitleField,
} from '@shared/components/forms/tareaFormUi';
import { useSnackbar } from 'notistack';
import { useRelationalData } from '@shared/hooks/useRelationalData';
import { CATEGORIAS } from './categoriasConstants';
import CategoriaPicker from './CategoriaPicker';
import { TransaccionRecurrenteForm } from '../recurrente';
import clienteAxios from '@shared/config/axios';
import { getMonedasFromCuenta, isCuentaMultimoneda } from '../cuentas/cuentaConstants';

const AR_TZ = 'America/Argentina/Buenos_Aires';
const MONTO_MAX = 1_000_000_000_000;

/** YYYY-MM-DD del día en Argentina (el backend interpreta las fechas en esa zona). */
const arDateKey = (value = new Date()) => {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return arDateKey(new Date());
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: AR_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
};

/** El backend guarda COMPLETADA; el form habla PAGADO. */
const toFormEstado = (estado) => {
  if (estado === 'PENDIENTE') return 'PENDIENTE';
  if (estado === 'CANCELADA' || estado === 'CANCELADO') return 'CANCELADA';
  return 'PAGADO';
};

const getId = (value) => (
  typeof value === 'string' ? value : (value?._id || value?.id || '')
);

const isCuentaDisponibleParaAlta = (cuenta) => (
  cuenta?.tipo !== 'MERCADO_PAGO' && cuenta?.activo !== false
);

const buildInitialFormData = (initialData = {}) => ({
  tipo: initialData.tipo || 'INGRESO',
  estado: toFormEstado(initialData.estado || 'PAGADO'),
  monto: initialData.monto != null && initialData.monto !== '' ? String(initialData.monto) : '',
  descripcion: initialData.descripcion || '',
  categoria: initialData.categoria || '',
  fecha: initialData.fecha ? arDateKey(initialData.fecha) : arDateKey(),
  cuenta: '',
  moneda: '',
  contacto: getId(initialData.contacto) || ''
});

const TIPO_OPTIONS = [
  { value: 'INGRESO', label: 'Ingreso' },
  { value: 'EGRESO', label: 'Egreso' },
];

const ESTADO_OPTIONS = [
  { value: 'PAGADO', label: 'Pago' },
  { value: 'PENDIENTE', label: 'Pendiente' },
];
const ESTADO_CANCELADA_OPTION = { value: 'CANCELADA', label: 'Cancelada' };

const RELATED_FIELDS = [
  {
    type: 'relational',
    name: 'cuenta',
    endpoint: '/cuentas',
    labelField: 'nombre',
    populate: ['moneda']
  },
  {
    type: 'relational',
    name: 'contacto',
    endpoint: '/contactos',
    labelField: 'nombre'
  }
];

const TransaccionForm = ({
  open,
  onClose,
  onSubmit,
  initialData = {},
  isEditing = false,
  /** Bloquea el selector de cuenta (alta desde el detalle de una cuenta). */
  lockCuenta = false,
}) => {
  const [formData, setFormData] = useState(() => buildInitialFormData(initialData));
  const [errors, setErrors] = useState({});
  const [isSaving, setIsSaving] = useState(false);
  const { enqueueSnackbar } = useSnackbar();

  const { relatedData, isLoading: isLoadingRelated } = useRelationalData({
    open,
    relatedFields: RELATED_FIELDS
  });

  const [selectedCuenta, setSelectedCuenta] = useState(null);
  const [isRecurrente, setIsRecurrente] = useState(false);

  const initialCuentaId = getId(initialData.cuenta);
  const initialMonedaId = getId(initialData.moneda);

  // Mercado Pago solo se actualiza por sync/CSV y las cuentas inactivas no reciben altas.
  // La cuenta seleccionada (por ejemplo al editar un registro viejo) siempre se conserva.
  const cuentaOptions = useMemo(() => {
    const todas = relatedData?.cuenta || [];
    const selectedId = getId(selectedCuenta);
    return todas.filter((cuenta) => (
      isCuentaDisponibleParaAlta(cuenta) || getId(cuenta) === selectedId
    ));
  }, [relatedData?.cuenta, selectedCuenta]);

  const isSelectedMultimoneda = isCuentaMultimoneda(selectedCuenta);
  const monedasCuenta = useMemo(
    () => (isSelectedMultimoneda ? getMonedasFromCuenta(selectedCuenta) : []),
    [isSelectedMultimoneda, selectedCuenta],
  );
  const monedaSeleccionada = useMemo(() => {
    if (isSelectedMultimoneda) {
      return (
        monedasCuenta.find((m) => m.id === String(formData.moneda))
        || monedasCuenta[0]
        || null
      );
    }
    return selectedCuenta?.moneda || null;
  }, [isSelectedMultimoneda, monedasCuenta, formData.moneda, selectedCuenta]);

  const categoriasDisponibles = useMemo(
    () => CATEGORIAS.filter((categoria) => categoria.tipos.includes(formData.tipo)),
    [formData.tipo],
  );

  // Efecto para reiniciar el formulario cuando se abre
  useEffect(() => {
    if (open) {
      setFormData(buildInitialFormData(initialData));
      setSelectedCuenta(null);
      setErrors({});
      setIsRecurrente(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Efecto para manejar la cuenta cuando los datos relacionales están disponibles
  useEffect(() => {
    if (!open || isLoadingRelated) return;
    if (!relatedData?.cuenta?.length || !initialCuentaId) return;

    const cuentaEncontrada = relatedData.cuenta.find((c) => getId(c) === initialCuentaId);
    if (!cuentaEncontrada) return;
    // Una cuenta Mercado Pago no admite altas nuevas; solo se conserva al editar.
    if (!isEditing && !isCuentaDisponibleParaAlta(cuentaEncontrada)) return;

    setSelectedCuenta(cuentaEncontrada);
    const multimoneda = isCuentaMultimoneda(cuentaEncontrada);
    const monedasDisponibles = multimoneda ? getMonedasFromCuenta(cuentaEncontrada) : [];
    const monedaCuentaId = getId(cuentaEncontrada.moneda);
    const resolvedMonedaId = multimoneda
      ? (
          monedasDisponibles.find((m) => m.id === String(initialMonedaId))?.id
          || monedasDisponibles[0]?.id
          || monedaCuentaId
        )
      : monedaCuentaId;
    setFormData((prev) => ({
      ...prev,
      cuenta: getId(cuentaEncontrada),
      moneda: resolvedMonedaId || ''
    }));
  }, [relatedData?.cuenta, initialCuentaId, initialMonedaId, open, isLoadingRelated, isEditing]);

  const handleChange = useCallback((name, value) => {
    setFormData((prev) => {
      const next = { ...prev, [name]: value };
      // La categoría debe existir para el tipo elegido (ingreso/egreso).
      if (name === 'tipo' && prev.categoria) {
        const categoria = CATEGORIAS.find((c) => c.valor === prev.categoria);
        if (categoria && !categoria.tipos.includes(value)) next.categoria = '';
      }
      return next;
    });
    setErrors((prev) => (prev[name] ? { ...prev, [name]: null } : prev));
  }, []);

  const handleMontoChange = (event) => {
    const value = event.target.value.replace(',', '.');
    if (value === '' || /^\d*\.?\d{0,2}$/.test(value)) {
      handleChange('monto', value);
    }
  };

  const validateForm = () => {
    const newErrors = {};
    const monto = Number(formData.monto);
    if (!formData.tipo) newErrors.tipo = 'Seleccione el tipo';
    if (!formData.monto) newErrors.monto = 'Ingrese el monto';
    else if (!Number.isFinite(monto) || monto <= 0) newErrors.monto = 'El monto debe ser mayor a cero';
    else if (monto > MONTO_MAX) newErrors.monto = 'El monto es demasiado grande';
    if (!formData.descripcion?.trim()) newErrors.descripcion = 'Ingrese una descripción';
    if (!formData.categoria) newErrors.categoria = 'Seleccione una categoría';
    if (!formData.fecha || Number.isNaN(new Date(`${formData.fecha}T12:00:00`).getTime())) {
      newErrors.fecha = 'Ingrese una fecha válida';
    }
    if (!selectedCuenta) newErrors.cuenta = 'Seleccione una cuenta';

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (event) => {
    event?.preventDefault?.();
    if (isSaving || !validateForm()) return;

    setIsSaving(true);
    try {
      const resolvedMoneda = formData.moneda
        || monedaSeleccionada?.id
        || monedaSeleccionada?._id
        || getId(selectedCuenta?.moneda)
        || '';
      const dataToSubmit = {
        ...formData,
        descripcion: formData.descripcion.trim(),
        monto: parseFloat(formData.monto),
        estado: formData.estado || 'PAGADO',
        cuenta: getId(selectedCuenta) || formData.cuenta,
        contacto: formData.contacto || null,
        ...(resolvedMoneda ? { moneda: resolvedMoneda } : {}),
      };

      // Los handlers de las páginas deben propagar el error para que el form no se cierre.
      await onSubmit(dataToSubmit);
      enqueueSnackbar(
        isEditing ? 'Transacción actualizada' : 'Transacción guardada',
        { variant: 'success' }
      );
      onClose();
    } catch (error) {
      console.error('Error al guardar:', error);
      const data = error.response?.data;
      const detalle = Array.isArray(data?.errors) ? data.errors.join(', ') : null;
      enqueueSnackbar(
        detalle || data?.message || data?.error || error.message || 'Error al guardar',
        { variant: 'error' }
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleRecurrenteToggle = () => {
    setIsRecurrente((prev) => !prev);
  };

  // Solo altas: editar una transacción nunca edita su regla recurrente.
  const handleRecurrenteSubmit = async (recurrenteData) => {
    try {
      const datosAEnviar = {
        ...recurrenteData,
        estado: 'ACTIVO', // Estado inicial siempre ACTIVO
        origen: {
          tipo: 'MANUAL',
          referencia: null
        }
      };

      // Eliminar propiedad si está vacía
      if (!datosAEnviar.propiedad) {
        delete datosAEnviar.propiedad;
      }

      // Eliminar campos que no corresponden al modelo recurrente
      delete datosAEnviar.fecha;
      delete datosAEnviar.moneda;

      await clienteAxios.post('/api/transaccionesrecurrentes', datosAEnviar);

      enqueueSnackbar('Transacción recurrente guardada', { variant: 'success' });
      onClose();
    } catch (error) {
      console.error('Error al guardar transacción recurrente:', error);
      enqueueSnackbar(
        error.response?.data?.message || error.message || 'Error al guardar',
        { variant: 'error' }
      );
    }
  };

  if (isRecurrente && !isEditing) {
    return (
      <TransaccionRecurrenteForm
        open={open}
        onClose={() => {
          setIsRecurrente(false);
          onClose();
        }}
        onSubmit={handleRecurrenteSubmit}
        initialData={{
          ...formData,
          cuenta: getId(selectedCuenta) || formData.cuenta,
          fechaInicio: formData.fecha,
          diaDelMes: String(Number(formData.fecha.slice(8, 10)) || new Date().getDate())
        }}
        relatedData={{
          cuentas: cuentaOptions,
          propiedades: []
        }}
        isEditing={false}
        onSwitchToSimple={(data) => {
          setIsRecurrente(false);
          setFormData((prev) => ({
            ...prev,
            ...data
          }));
        }}
      />
    );
  }

  return (
    <FormWindow
      open={open}
      onClose={onClose}
      onSubmit={handleSubmit}
      title={isEditing ? 'Editar transacción' : 'Nueva transacción'}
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
        autoFocus={!isEditing}
      />

      <TareaFormRow icon={MontoIcon}>
        <TextField
          fullWidth
          label="Monto"
          value={formData.monto || ''}
          onChange={handleMontoChange}
          error={!!errors.monto}
          helperText={errors.monto}
          inputProps={{ inputMode: 'decimal' }}
          InputProps={{
            startAdornment: monedaSeleccionada?.simbolo && (
              <InputAdornment position="start">
                <Box component="span" sx={{ color: monedaSeleccionada.color || 'inherit', fontWeight: 600 }}>
                  {monedaSeleccionada.simbolo}
                </Box>
              </InputAdornment>
            ),
          }}
        />
      </TareaFormRow>

      <TareaFormRow icon={EstadoIcon} align="center">
        <TareaFormTipoSelector
          label="Estado"
          value={formData.estado}
          options={formData.estado === 'CANCELADA' ? [...ESTADO_OPTIONS, ESTADO_CANCELADA_OPTION] : ESTADO_OPTIONS}
          onChange={(value) => handleChange('estado', value)}
        />
      </TareaFormRow>

      <TareaFormRow icon={FechaIcon}>
        <TextField
          fullWidth
          type="date"
          label="Fecha"
          value={formData.fecha || ''}
          onChange={(e) => handleChange('fecha', e.target.value)}
          error={!!errors.fecha}
          helperText={errors.fecha}
        />
      </TareaFormRow>

      <TareaFormRow icon={CuentaIcon}>
          <Autocomplete
            key={`cuenta-${open}-${selectedCuenta?.id || 'new'}`}
            value={selectedCuenta}
            disabled={lockCuenta}
            onChange={(event, newValue) => {
              setSelectedCuenta(newValue);
              setErrors((prev) => (prev.cuenta ? { ...prev, cuenta: null } : prev));
              if (newValue) {
                const monedasOpciones = isCuentaMultimoneda(newValue)
                  ? getMonedasFromCuenta(newValue)
                  : [];
                const nextMonedaId = isCuentaMultimoneda(newValue)
                  ? (monedasOpciones[0]?.id || newValue.moneda?._id || newValue.moneda?.id || newValue.moneda || '')
                  : (newValue.moneda?._id || newValue.moneda?.id || newValue.moneda || '');
                setFormData(prev => ({
                  ...prev,
                  cuenta: newValue._id || newValue.id,
                  moneda: nextMonedaId
                }));
              } else {
                setFormData(prev => ({
                  ...prev,
                  cuenta: '',
                  moneda: ''
                }));
              }
            }}
            options={cuentaOptions}
            getOptionLabel={(option) => `${option?.nombre || ''} - ${option?.tipo || ''}`}
            loading={isLoadingRelated}
            renderInput={(params) => (
              <TextField
                {...params}
                label="Cuenta"
                error={!!errors.cuenta}
                helperText={errors.cuenta}
                InputLabelProps={{
                  ...params.InputLabelProps,
                  shrink: true
                }}
              />
            )}
            isOptionEqualToValue={(option, value) => 
              option?._id === value?._id || 
              option?.id === value?.id
            }
            renderOption={(props, option) => {
              const { key, ...otherProps } = props;
              return (
                <Box 
                  key={key} 
                  component="li" 
                  {...otherProps}
                  sx={{ 
                    py: 1,
                    px: 2,
                    borderBottom: t => `1px solid ${t.palette.divider}`,
                    '&:last-child': {
                      borderBottom: 'none'
                    }
                  }}
                >
                  <Box>
                    <Typography variant="subtitle2">{option.nombre}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {isCuentaMultimoneda(option)
                        ? `${getMonedasFromCuenta(option).map((m) => m.simbolo).join(' · ') || 'Multimoneda'} - ${option.tipo}`
                        : `${option.moneda?.simbolo || '$'} - ${option.tipo}`}
                    </Typography>
                  </Box>
                </Box>
              );
            }}
          />
        {/* Cuentas con varias monedas (p. ej. Efectivo) */}
        {isSelectedMultimoneda && monedasCuenta.length > 0 && (
          <TareaFormTipoSelector
            label="Moneda"
            value={String(formData.moneda)}
            options={monedasCuenta.map((moneda) => ({
              value: moneda.id,
              label: `${moneda.simbolo} ${moneda.codigo}`,
            }))}
            onChange={(value) => handleChange('moneda', value)}
            sx={{ mt: 1.5 }}
          />
        )}
      </TareaFormRow>

      {(relatedData?.contacto?.length > 0 || formData.contacto) && (
        <TareaFormRow icon={ContactoIcon}>
            <Autocomplete
              options={relatedData?.contacto || []}
              value={
                (relatedData?.contacto || []).find((c) => getId(c) === formData.contacto) || null
              }
              onChange={(_, newValue) => {
                const nextId = getId(newValue);
                setFormData((prev) => {
                  const next = { ...prev, contacto: nextId };
                  if (newValue && !prev.categoria) {
                    const suggested =
                      (prev.tipo === 'INGRESO'
                        ? newValue.categoriaIngreso
                        : newValue.categoriaEgreso) || newValue.categoriaDefault;
                    const valid = suggested && CATEGORIAS.some(
                      (c) => c.valor === suggested && c.tipos.includes(prev.tipo)
                    );
                    if (valid) next.categoria = suggested;
                  }
                  return next;
                });
              }}
              getOptionLabel={(option) => option?.nombre || ''}
              isOptionEqualToValue={(option, value) => getId(option) === getId(value)}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Contacto (opcional)"
                  placeholder="Sin contacto"
                />
              )}
              renderOption={(props, option) => {
                const { key, ...otherProps } = props;
                return (
                  <Box component="li" key={key || getId(option)} {...otherProps}>
                    <Box>
                      <Typography variant="subtitle2">{option.nombre}</Typography>
                      {option.categoriaDefault && (
                        <Typography variant="caption" color="text.secondary">
                          {option.categoriaDefault}
                        </Typography>
                      )}
                    </Box>
                  </Box>
                );
              }}
            />
        </TareaFormRow>
      )}

      <CategoriaPicker
        categorias={categoriasDisponibles}
        value={formData.categoria}
        onChange={(valor) => handleChange('categoria', valor)}
        error={errors.categoria}
      />

      {/* Solo al crear: editar no modifica reglas recurrentes */}
      {!isEditing && (
        <TareaFormRow icon={RecurrenteIcon} align="center">
          <TareaFormSwitch
            checked={isRecurrente}
            onChange={handleRecurrenteToggle}
            label="Recurrente"
            sx={{ width: '100%', justifyContent: 'space-between' }}
          />
        </TareaFormRow>
      )}
    </FormWindow>
  );
};

export default TransaccionForm; 