import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Box, IconButton, Tooltip } from '@mui/material';
import AddOutlined from '@mui/icons-material/AddOutlined';
import CloseOutlined from '@mui/icons-material/CloseOutlined';
import DeleteOutlined from '@mui/icons-material/DeleteOutlined';
import { useSnackbar } from 'notistack';
import clienteAxios from '@shared/config/axios';
import { SystemButtons } from '@shared/components/common/SystemButtons';
import EmergentWindow from '@shared/components/common/EmergentWindow';
import { useValuesVisibility } from '@shared/context';
import { useScopedCRUD, useScopedPageHistory } from '@shared/hooks';
import { emergentWindowIconButtonSx } from '@shared/styles/emergentWindowStyles';
import { fetchTasksByObjetivo } from '../tasks/api/tasksApi';
import { TareaForm } from '../tasks/form';
import { useObjetivosLight } from '../tasks/hooks/useObjetivosLight';
import ObjetivoForm from './ObjetivoForm';
import ObjetivosGrid from './ObjetivosGrid';

function HeaderAction({ label, onClick, Icon, color = 'primary.main' }) {
  return (
    <Tooltip title={label}>
      <IconButton size="small" onClick={onClick} aria-label={label} sx={{ ...emergentWindowIconButtonSx, color }}>
        <Icon />
      </IconButton>
    </Tooltip>
  );
}

/** Objetivos en una ventana sobre la página actual: lista, alta, edición y deshacer propios. */
export default function ObjetivosDialog({ open, onClose }) {
  const {
    objetivos,
    setObjetivos,
    isFetching,
    refetch: refetchObjetivos,
  } = useObjetivosLight();
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingObjetivo, setEditingObjetivo] = useState(null);
  const [isTareaFormOpen, setIsTareaFormOpen] = useState(false);
  const [selectedObjetivo, setSelectedObjetivo] = useState(null);
  const [selectedObjetivos, setSelectedObjetivos] = useState([]);
  const { enqueueSnackbar } = useSnackbar();
  const { showValues } = useValuesVisibility();

  const fetchObjetivos = useCallback(async () => {
    const docs = await refetchObjetivos({ force: true });
    return docs ? { docs } : null;
  }, [refetchObjetivos]);

  // Función estable para el historial
  const fetchObjetivosStable = useCallback(async () => {
    const docs = await refetchObjetivos({ force: true });
    if (!docs) throw new Error('Error al cargar Objetivos');
    return { docs };
  }, [refetchObjetivos]);

  const tareaApiService = useMemo(() => ({
    create: (data) => clienteAxios.post('/api/tareas', data).then(res => res.data),
    update: (id, data) => clienteAxios.put(`/api/tareas/${id}`, data).then(res => res.data),
    delete: (id) => clienteAxios.delete(`/api/tareas/${id}`).then(res => res.data),
    getById: (id) => clienteAxios.get(`/api/tareas/${id}`).then(res => res.data),
  }), []);

  const {
    createWithHistory,
    updateWithHistory,
    deleteWithHistory,
  } = useScopedPageHistory(
    fetchObjetivosStable,
    (error) => {
      console.error('Error al revertir acción:', error);
      enqueueSnackbar('Error al revertir la acción', { variant: 'error' });
    },
    // Se abre sobre otra página: el historial es el de objetivos, no el de la ruta actual
    { scope: 'objetivos', forcedPath: '/objetivos' },
  );

  const { updateWithHistory: updateTareaWithHistory, createWithHistory: createTareaWithHistory } = useScopedCRUD(
    'objetivos',
    'tarea',
    tareaApiService,
  );

  const handleSelectobjetivo = useCallback((objetivoId) => {
    setSelectedObjetivos((prev) => (
      prev.includes(objetivoId) ? prev.filter((id) => id !== objetivoId) : [...prev, objetivoId]
    ));
  }, []);

  const handleDeleteSelected = useCallback(async () => {
    if (selectedObjetivos.length === 0) return;
    
    try {
      // Eliminar todas las tareas seleccionadas usando el sistema de historial
      const results = await Promise.allSettled(
        selectedObjetivos.map(id => deleteWithHistory(id))
      );
      
      // Contar eliminaciones exitosas y fallidas
      const successful = results.filter(result => 
        result.status === 'fulfilled' && 
        (result.value?.success !== false)
      ).length;
      
      const failed = results.length - successful;
      
      // Actualizar estado local inmediatamente removiendo los objetivos eliminados
      setObjetivos(prevObjetivos => 
        prevObjetivos.filter(objetivo => !selectedObjetivos.includes(objetivo._id))
      );
      
      // Mostrar mensaje apropiado
      if (successful > 0) {
        enqueueSnackbar(`${successful} objetivo(s) eliminado(s) exitosamente`, { variant: 'success' });
      }
      
      if (failed > 0) {
        enqueueSnackbar(`${failed} objetivo(s) ya fueron eliminados`, { variant: 'warning' });
      }
      
      setSelectedObjetivos([]);

      // Recargar datos después de un breve delay para asegurar sincronización
      setTimeout(() => {
        fetchObjetivos();
      }, 500);
      
    } catch (error) {
      console.error('Error al eliminar objetivos:', error);
      enqueueSnackbar('Error al eliminar los Objetivos', { variant: 'error' });
    }
  }, [selectedObjetivos, deleteWithHistory, enqueueSnackbar, fetchObjetivos]);

  const openNew = useCallback(() => {
    setEditingObjetivo(null);
    setIsFormOpen(true);
  }, []);

  useEffect(() => {
    if (!open) setSelectedObjetivos([]);
  }, [open]);

  const handleFormSubmit = async (formData) => {
    try {
      const dataToSend = {
        ...formData,
        fechaInicio: formData.fechaInicio ? formData.fechaInicio.toISOString() : new Date().toISOString(),
        fechaFin: formData.fechaFin ? formData.fechaFin.toISOString() : null,
      };

      let response;
      if (editingObjetivo) {
        // Usar la función con historial automático
        response = await updateWithHistory(
          editingObjetivo._id || editingObjetivo.id, 
          dataToSend, 
          editingObjetivo
        );
        enqueueSnackbar('Objetivo actualizado exitosamente', { variant: 'success' });
      } else {
        // Usar la función con historial automático
        response = await createWithHistory(dataToSend);
        enqueueSnackbar('Objetivo creado exitosamente', { variant: 'success' });
      }
      
      setIsFormOpen(false);
      setEditingObjetivo(null);
      await fetchObjetivos();
    } catch (error) {
      console.error('Error:', error);
      enqueueSnackbar(
        error.response?.data?.error || 'Error al guardar el objetivo', 
        { variant: 'error' }
      );
    }
  };

  const handleEdit = useCallback((objetivo) => {
    setEditingObjetivo(objetivo);
    setIsFormOpen(true);
  }, []);

  const handleDelete = useCallback(async (id) => {
    try {
      // Usar la función con historial automático
      await deleteWithHistory(id);
      enqueueSnackbar('Objetivo eliminado exitosamente', { variant: 'success' });
      await fetchObjetivos();
    } catch (error) {
      console.error('Error al eliminar objetivo:', error);
      enqueueSnackbar('Error al eliminar el objetivo', { variant: 'error' });
    }
  }, [deleteWithHistory, enqueueSnackbar, fetchObjetivos]);

  const handleLoadObjetivoTareas = useCallback(async (objetivoId) => {
    const existing = objetivos.find((o) => String(o._id || o.id) === String(objetivoId));
    if (existing?.tareas?.length) return;
    try {
      const tareas = await fetchTasksByObjetivo(objetivoId);
      setObjetivos((prev) => prev.map((o) => (
        String(o._id || o.id) === String(objetivoId) ? { ...o, tareas } : o
      )));
    } catch (error) {
      console.error('Error al cargar tareas del objetivo:', error);
      enqueueSnackbar('Error al cargar tareas del objetivo', { variant: 'error' });
    }
  }, [objetivos, enqueueSnackbar]);

  const handleUpdateTarea = useCallback((tareaActualizada) => {
    setObjetivos((prevObjetivos) =>
      prevObjetivos.map((objetivo) => {
        const objetivoIdTarea = tareaActualizada.objetivo?._id || tareaActualizada.objetivo;
        if (objetivo._id === objetivoIdTarea) {
          const tareas = Array.isArray(objetivo.tareas) ? objetivo.tareas : [];
          return {
            ...objetivo,
            tareas: tareas.map((tarea) =>
              (tarea._id === tareaActualizada._id ? tareaActualizada : tarea),
            ),
          };
        }
        return objetivo;
      }),
    );
  }, []);

  const handleAddTarea = (objetivo) => {
    setSelectedObjetivo(objetivo);
    setIsTareaFormOpen(true);
  };

  const handleTareaSubmit = async (formData) => {
    try {
      const datosAEnviar = {
        ...formData,
        objetivo: selectedObjetivo._id
      };

      await createTareaWithHistory(datosAEnviar);
      enqueueSnackbar('Tarea creada exitosamente', { variant: 'success' });
      const objetivoId = selectedObjetivo?._id || selectedObjetivo?.id;
      setIsTareaFormOpen(false);
      setSelectedObjetivo(null);
      await fetchObjetivos();
      if (objetivoId) {
        const tareas = await fetchTasksByObjetivo(objetivoId);
        setObjetivos((prev) => prev.map((o) => (
          String(o._id || o.id) === String(objetivoId) ? { ...o, tareas } : o
        )));
      }
    } catch (error) {
      console.error('Error al crear tarea:', error);
      enqueueSnackbar('Error al crear la tarea', { variant: 'error' });
    }
  };

  const selecting = selectedObjetivos.length > 0;

  return (
    <EmergentWindow
      open={open}
      onClose={onClose}
      title={selecting ? `${selectedObjetivos.length} seleccionados` : 'Objetivos'}
      headerActions={selecting ? (
        <>
          <HeaderAction label="Eliminar seleccionados" onClick={handleDeleteSelected} Icon={DeleteOutlined} color="error.main" />
          <HeaderAction label="Cancelar selección" onClick={() => setSelectedObjetivos([])} Icon={CloseOutlined} color="text.secondary" />
        </>
      ) : (
        <>
          <SystemButtons.ScopedUndoButton scope="objetivos" />
          <HeaderAction label="Nuevo objetivo" onClick={openNew} Icon={AddOutlined} />
        </>
      )}
    >
      <Box sx={{ px: { xs: 1, sm: 2 }, pt: 1, pb: 3 }} aria-busy={isFetching}>
        <ObjetivosGrid
          objetivos={objetivos}
          onEdit={handleEdit}
          onDelete={handleDelete}
          onAdd={openNew}
          onUpdateTarea={handleUpdateTarea}
          onLoadObjetivoTareas={handleLoadObjetivoTareas}
          onAddTarea={handleAddTarea}
          showValues={showValues}
          updateWithHistory={updateWithHistory}
          updateTareaWithHistory={updateTareaWithHistory}
          isMultiSelectMode={selecting}
          selectedObjetivos={selectedObjetivos}
          onSelectobjetivo={handleSelectobjetivo}
        />
      </Box>

      <ObjetivoForm
        open={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        onSubmit={handleFormSubmit}
        isEditing={!!editingObjetivo}
        initialData={editingObjetivo}
        createWithHistory={createWithHistory}
        updateWithHistory={updateWithHistory}
        deleteWithHistory={deleteWithHistory}
      />

      {isTareaFormOpen && (
        <TareaForm
          open={isTareaFormOpen}
          onClose={() => {
            setIsTareaFormOpen(false);
            setSelectedObjetivo(null);
          }}
          onSubmit={handleTareaSubmit}
          isEditing={false}
          initialData={null}
          objetivoId={selectedObjetivo?._id}
          objetivos={objetivos}
          onObjetivosUpdate={fetchObjetivos}
        />
      )}
    </EmergentWindow>
  );
}
