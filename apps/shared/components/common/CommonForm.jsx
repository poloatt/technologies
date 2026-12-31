import React, { useState, useEffect, useCallback, useMemo } from 'react';
import FormWindow from '../forms/FormWindow';
import { CommonField } from './CommonField';
import { useSnackbar } from 'notistack';
import { useRelationalData } from '../../hooks/useRelationalData';

const EntityForm = ({ 
  open, 
  onClose, 
  onSubmit,
  title,
  fields = [],
  initialData = {},
  isEditing = false
}) => {
  const { 
    relatedData, 
    isLoading: isLoadingRelated
  } = useRelationalData({
    open,
    relatedFields: fields.filter(f => f.type === 'relational')
  });

  const [formData, setFormData] = useState(initialData);
  const [errors, setErrors] = useState({});
  const [isSaving, setIsSaving] = useState(false);
  const { enqueueSnackbar } = useSnackbar();

  useEffect(() => {
    if (open) {
      setFormData(initialData);
      setErrors({});
    }
  }, [open]);

  const handleChange = useCallback((event) => {
    const { name, value } = event.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
    
    setErrors(prev => ({
      ...prev,
      [name]: null
    }));
  }, []);

  const validateForm = useCallback(() => {
    const newErrors = {};
    let isValid = true;

    fields.forEach(field => {
      if (field.required && !formData[field.name]) {
        newErrors[field.name] = 'Este campo es requerido';
        isValid = false;
      }
    });

    setErrors(newErrors);
    return isValid;
  }, [fields, formData]);

  const handleSubmit = useCallback(async (event) => {
    event?.preventDefault?.();

    if (!validateForm()) {
      enqueueSnackbar('Por favor, complete todos los campos requeridos', { 
        variant: 'error'
      });
      return;
    }

    setIsSaving(true);
    try {
      await onSubmit(formData);
      enqueueSnackbar(
        isEditing ? 'Datos actualizados exitosamente' : 'Datos guardados exitosamente', 
        { 
          variant: 'success'
        }
      );
      onClose();
    } catch (error) {
      console.error('Error al guardar:', error);
      enqueueSnackbar(error.message || 'Error al guardar los datos', { 
        variant: 'error'
      });
    } finally {
      setIsSaving(false);
    }
  }, [formData, onSubmit, onClose, validateForm, enqueueSnackbar, isEditing]);

  const formFields = useMemo(() => {
    return fields.map(field => (
      <CommonField
        key={field.name}
        field={field}
        value={formData[field.name]}
        onChange={handleChange}
        error={errors[field.name]}
        isLoading={field.type === 'relational' && isLoadingRelated}
        relatedData={field.type === 'relational' ? relatedData : undefined}
        onCreateNew={field.onCreateNew}
        formData={formData}
      />
    ));
  }, [fields, formData, handleChange, errors, isLoadingRelated, relatedData]);

  return (
    <FormWindow
      open={open}
      onClose={onClose}
      onSubmit={handleSubmit}
      title={title}
      saveLabel={isEditing ? 'Actualizar' : 'Guardar'}
      saving={isSaving}
      loading={isLoadingRelated}
    >
      {formFields}
    </FormWindow>
  );
};

export default EntityForm;
