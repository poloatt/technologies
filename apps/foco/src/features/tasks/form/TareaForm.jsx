import React, { useState, useEffect, useRef, Suspense, useMemo } from 'react';
import {
  TextField,
  Box,
  Alert,
  Button,
  Link,
} from '@mui/material';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import {
  TareaFormTipoSelector,
  TAREA_FORM_TIPO_EVENTO_TAREA,
  TareaFormHeader,
  TareaFormFooter,
  TareaFormPriorityToggle,
  tareaFormTitleFieldSx,
  TareaFormHeaderTitleRow,
  TAREA_FORM_HEADER_ACTION_GUTTER,
  TareaFormDialogShell,
  TareaFormAttachmentsSection,
  useTareaFormAttachments,
} from '@shared/components/forms/tareaFormUi';
import { useAuth } from '@shared/context/AuthContext';
import TareaFormAdvancedFields from './TareaFormAdvancedFields';
import TareaDelegateDialog from '../components/TareaDelegateDialog';
import TareaFormDetailShell from './components/TareaFormDetailShell';
import { useResponsive } from '@shared/hooks';
import { useSnackbar } from 'notistack';
import clienteAxios from '@shared/config/axios';
import {
  cleanDescriptionForForm,
  resolveTareaFormRrule,
} from './tareaRecurrenceFormUtils';
import {
  hasUnsavedChanges,
  keepFailedDraft,
  mergeExternalChanges,
  takeFailedDraft,
} from './tareaFormState';
import { isDateOnlyDueRaw } from '@shared/utils/taskDateUtils';
import { taskHasTimedSchedule } from '@shared/utils/googleTasksScheduleNotes';

const ObjetivoForm = React.lazy(() => import('../../objetivos/ObjetivoForm'));

/** Una tarea de Google sin hora guarda solo el día (T12:00Z): no hay que mostrarle un horario. */
function isDayOnlyTask(tarea) {
  return tarea?.tipo !== 'EVENTO'
    && isDateOnlyDueRaw(tarea?.fechaInicio || tarea?.fechaVencimiento)
    && !taskHasTimedSchedule(tarea);
}

function buildFormState(tarea, objetivoId) {
  const toDate = (value) => (value ? new Date(value) : null);
  return {
    titulo: '',
    prioridad: 'BAJA',
    archivos: [],
    completada: false,
    ...tarea,
    descripcion: cleanDescriptionForForm(tarea?.descripcion),
    rrule: resolveTareaFormRrule(tarea),
    tipo: tarea?.tipo === 'EVENTO' ? 'EVENTO' : 'TAREA',
    allDay: tarea?.allDay ?? (isDayOnlyTask(tarea) ? true : undefined),
    fechaInicio: toDate(tarea?.fechaInicio) || toDate(tarea?.fechaVencimiento) || new Date(),
    fechaFin: toDate(tarea?.fechaFin),
    fechaVencimiento: toDate(tarea?.fechaVencimiento),
    objetivo: objetivoId || (tarea?.objetivo?._id || tarea?.objetivo) || null,
    estado: tarea?.estado || 'PENDIENTE',
    subtareas: tarea?.subtareas || [],
    owners: tarea?.owners || [],
    usuario: tarea?.usuario,
    googleTasksSync: tarea?.googleTasksSync || { enabled: !tarea?._id },
  };
}

/**
 * Componente de formulario para crear/editar tareas
 * 
 * @param {boolean} open - Controla si el diálogo está abierto
 * @param {Function} onClose - Función para cerrar el diálogo
 * @param {Function} onSubmit - Función que se llama al enviar el formulario (requerida)
 * @param {Object} initialData - Datos iniciales para edición (opcional)
 * @param {boolean} isEditing - Indica si se está editando una tarea existente
 * @param {string} objetivoId - ID del objetivo si se está creando desde un objetivo específico (opcional)
 * @param {Array} objetivos - Lista de objetivos disponibles (opcional)
 * @param {Function} onObjetivosUpdate - Función para actualizar la lista de objetivos (opcional)
 * @param {Function} updateWithHistory - Función para actualizar tareas con historial (opcional)
 *   Solo se usa para actualizar subtareas dentro del formulario cuando la tarea ya está guardada.
 *   Si no se proporciona, las actualizaciones de subtareas solo funcionarán para subtareas nuevas (sin _id).
 * @param {'dialog'|'detail'} shell - Contenedor: diálogo centrado o detalle (drawer / half-screen)
 * @param {string} agendaView - Horizonte ahora|luego (posiciona el panel desktop)
 * @param {boolean} desktopHalfScreen - Panel a mitad de pantalla en desktop
 * @param {boolean} embedded - En desktop, rellena la columna padre en lugar de Dialog
 * @param {Function} actionsToolbar - Toolbar de acciones rápidas (detalle)
 */
const TareaForm = ({ 
  open, 
  onClose, 
  onSubmit, 
  initialData = null, 
  isEditing,
  objetivoId,
  objetivos,
  onObjetivosUpdate,
  updateWithHistory,
  shell = 'dialog',
  agendaView = 'ahora',
  desktopHalfScreen = false,
  embedded = false,
  actionsToolbar,
  onDelegateRequest,
}) => {
  const { isMobile } = useResponsive();
  const { user } = useAuth();
  const [isObjetivoFormOpen, setIsObjetivoFormOpen] = useState(false);
  const [delegateOpen, setDelegateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const { enqueueSnackbar } = useSnackbar();
  
  const [formData, setFormData] = useState(() => buildFormState(initialData, objetivoId));
  /** Lo último que se sabe guardado: contra esto se mide qué editó el usuario. */
  const savedRef = useRef(formData);
  const openedIdRef = useRef(null);
  /** Vuelve a montar el panel si se lo quiso cerrar y no se pudo guardar. */
  const [shellKey, setShellKey] = useState(0);

  const [errors, setErrors] = useState({});
  const [syncingToGoogle, setSyncingToGoogle] = useState(false);
  const { handleFileChange, removeFile } = useTareaFormAttachments(setFormData);

  const isGoogleCalendarReadonly = useMemo(() => {
    const sync = formData.googleCalendarSync || initialData?.googleCalendarSync;
    const tipo = formData.tipo || initialData?.tipo;
    return String(tipo || '').toUpperCase() === 'EVENTO'
      && Boolean(sync?.googleEventId);
  }, [formData.googleCalendarSync, formData.tipo, initialData]);
  const calendarHtmlLink = formData.googleCalendarSync?.htmlLink
    || initialData?.googleCalendarSync?.htmlLink
    || null;

  const openInGoogleCalendar = () => {
    if (calendarHtmlLink) {
      window.open(calendarHtmlLink, '_blank', 'noopener,noreferrer');
    }
  };
  const canSelectTipo = !isEditing && !initialData?._id;

  useEffect(() => {
    if (!open) {
      openedIdRef.current = null;
      return;
    }
    const incoming = buildFormState(initialData, objetivoId);
    const id = initialData?._id || 'nueva';
    if (openedIdRef.current !== id) {
      openedIdRef.current = id;
      setFormData(takeFailedDraft(id) || incoming);
      setErrors({});
    } else {
      // Se recargó la lista con la tarea abierta: no pisa lo que se está escribiendo
      const saved = savedRef.current;
      setFormData((prev) => mergeExternalChanges(saved, prev, incoming));
    }
    savedRef.current = incoming;
  }, [initialData, open, objetivoId]);

  const isDirty = Boolean(isEditing) && !isGoogleCalendarReadonly
    && hasUnsavedChanges(savedRef.current, formData);

  const handleChange = (field) => (event) => {
    setFormData(prev => ({
      ...prev,
      [field]: event.target.value
    }));
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: null }));
    }
  };

  const handleToggleSubtarea = async (index) => {
    try {
      const subtarea = formData.subtareas[index];
      
      // Si la subtarea es nueva (no tiene _id), solo actualizamos el estado local
      if (!subtarea._id) {
        setFormData(prev => ({
          ...prev,
          subtareas: prev.subtareas.map((st, i) => 
            i === index ? { ...st, completada: !st.completada } : st
          )
        }));
        return;
      }

      // Validar que la tarea esté guardada y que updateWithHistory esté disponible
      if (!formData._id) {
        enqueueSnackbar('Guarda la tarea primero antes de actualizar subtareas', { variant: 'warning' });
        return;
      }

      if (!updateWithHistory) {
        enqueueSnackbar('Función de actualización no disponible', { variant: 'error' });
        return;
      }

      // Guardar el estado original
      const tareaOriginal = { ...formData };
      
      // Preparar las subtareas actualizadas
      const subtareasActualizadas = formData.subtareas.map((st, i) => 
        i === index ? { ...st, completada: !st.completada } : st
      );
      
      // Determinar nuevo estado basado en subtareas
      const todasCompletadas = subtareasActualizadas.every(st => st.completada);
      const algunaCompletada = subtareasActualizadas.some(st => st.completada);
      let nuevoEstado = 'PENDIENTE';
      if (todasCompletadas) {
        nuevoEstado = 'COMPLETADA';
      } else if (algunaCompletada) {
        nuevoEstado = 'EN_PROGRESO';
      }
      
      // Preparar actualización incluyendo estado y completada cuando corresponda
      const updateData = {
        subtareas: subtareasActualizadas,
        estado: nuevoEstado
      };
      
      // Si todas las subtareas están completadas, marcar la tarea como completada
      if (todasCompletadas) {
        updateData.completada = true;
      } else {
        updateData.completada = false;
      }
      
      const response = await updateWithHistory(formData._id, updateData, tareaOriginal);

      // Actualizamos el estado local con los datos del servidor
      if (response) {
        savedRef.current = { ...savedRef.current, subtareas: response.subtareas || subtareasActualizadas };
        setFormData(prev => ({
          ...prev,
          subtareas: response.subtareas || subtareasActualizadas,
          estado: response.estado || nuevoEstado,
          completada: response.completada !== undefined ? response.completada : (todasCompletadas ? true : false)
        }));
        enqueueSnackbar('Subtarea actualizada exitosamente', { variant: 'success' });
      }
    } catch (error) {
      console.error('Error al actualizar subtarea:', error);
      enqueueSnackbar('Error al actualizar subtarea', { variant: 'error' });
    }
  };

  const isDetailShell = shell === 'detail';

  /** Devuelve si se guardó o quedó guardándose. */
  const handleSubmit = async () => {
    if (isGoogleCalendarReadonly) {
      if (calendarHtmlLink) openInGoogleCalendar();
      else onClose?.();
      return true;
    }
    if (saving || !validateForm()) return false;

    const isEvento = formData.tipo === 'EVENTO';
    const toIso = (date) => (date instanceof Date ? date.toISOString() : date || null);
    const save = () => onSubmit({
      ...formData,
      tipo: isEvento ? 'EVENTO' : 'TAREA',
      fechaInicio: toIso(formData.fechaInicio) || new Date().toISOString(),
      fechaVencimiento: toIso(formData.fechaVencimiento),
      fechaFin: toIso(formData.fechaFin),
      objetivo: objetivoId || formData.objetivo || null,
      rrule: formData.rrule || null,
    });

    if (isDetailShell && isEditing) {
      // Vuelve ya a la lista y guarda detrás; si falla, lo escrito reaparece al abrir la tarea
      onClose?.();
      Promise.resolve(save()).catch((error) => {
        console.error('Error al guardar la tarea:', error);
        return false;
      }).then((saved) => {
        if (saved !== false) return;
        keepFailedDraft(formData._id, formData);
        enqueueSnackbar('Tus cambios siguen ahí: abre la tarea para reintentar', { variant: 'warning' });
      });
      return true;
    }

    setSaving(true);
    try {
      // Si falló, quien guarda ya avisó: el formulario queda abierto con lo escrito
      if (await save() === false) return false;
      onClose?.();
      return true;
    } catch (error) {
      console.error('Error al guardar la tarea:', error);
      enqueueSnackbar(error.message || 'Error al guardar la tarea', { variant: 'error' });
      return false;
    } finally {
      setSaving(false);
    }
  };

  /** Cerrar tocando afuera o deslizando guarda lo editado; «Descartar» es el botón del pie. */
  const handleDismiss = async () => {
    if (!isDirty) {
      onClose?.();
      return;
    }
    if (!await handleSubmit()) setShellKey((key) => key + 1);
  };

  const validateForm = () => {
    const newErrors = {};
    
    if (!formData.titulo) {
      newErrors.titulo = 'El título es requerido';
    }
    if (!formData.estado) {
      newErrors.estado = 'El estado es requerido';
    }
    if (!formData.fechaInicio) {
      newErrors.fechaInicio = 'La fecha de inicio es requerida';
    }
    if (formData.fechaFin && formData.fechaInicio > formData.fechaFin) {
      newErrors.fechaFin = 'La fecha de fin debe ser posterior a la fecha de inicio';
    }
    
    const isEvento = formData.tipo === 'EVENTO';
    if (!isEvento && !objetivoId && !formData.objetivo) {
      newErrors.objetivo = 'El objetivo es requerido';
    }
    
    setErrors(newErrors);
    const [firstError] = Object.values(newErrors);
    if (firstError) enqueueSnackbar(firstError, { variant: 'warning' });
    return !firstError;
  };

  const handleObjetivosubmit = async (objetivoData) => {
    try {
      const response = await clienteAxios.post('/api/objetivos', objetivoData);
      const nuevoobjetivo = response.data;
      
      // Actualizar el campo de objetivo en el formulario
      setFormData((prev) => ({
        ...prev,
        objetivo: nuevoobjetivo._id || nuevoobjetivo.id,
        googleTasksSync: {
          ...(prev.googleTasksSync || {}),
          ...(nuevoobjetivo.googleTasksSync?.googleTaskListId
            ? { googleTaskListId: nuevoobjetivo.googleTasksSync.googleTaskListId }
            : {}),
        },
      }));
      
      // Cerrar el formulario de objetivo
      setIsObjetivoFormOpen(false);
      
      // Actualizar la lista de Objetivos
      if (onObjetivosUpdate) {
        await onObjetivosUpdate();
      }
      
      enqueueSnackbar('objetivo creado exitosamente', { variant: 'success' });
    } catch (error) {
      console.error('Error al crear objetivo:', error);
      enqueueSnackbar(
        error.response?.data?.error || 'Error al crear el objetivo', 
        { variant: 'error' }
      );
    }
  };

  const handleSyncToGoogle = async () => {
    if (!formData._id) {
      enqueueSnackbar('Guarda la tarea primero antes de sincronizar', { variant: 'warning' });
      return;
    }

    try {
      setSyncingToGoogle(true);

      if (!formData.googleTasksSync?.enabled) {
        setFormData((prev) => ({
          ...prev,
          googleTasksSync: {
            ...(prev.googleTasksSync || {}),
            enabled: true,
            needsSync: true,
            syncStatus: 'pending',
          },
        }));
        savedRef.current = {
          ...savedRef.current,
          googleTasksSync: { ...savedRef.current.googleTasksSync, enabled: true },
        };
        // Persist enable before one-shot sync so export queue picks it up
        await clienteAxios.put(`/api/tareas/${formData._id}`, {
          googleTasksSync: {
            enabled: true,
            googleTaskId: formData.googleTasksSync?.googleTaskId ?? null,
            googleTaskListId: formData.googleTasksSync?.googleTaskListId ?? null,
            syncStatus: 'pending',
            needsSync: true,
            hasTimedSchedule: Boolean(formData.googleTasksSync?.hasTimedSchedule),
            localVersion: formData.googleTasksSync?.localVersion || 0,
          },
        });
      }
      
      const response = await clienteAxios.post(`/api/google-tasks/sync/task/${formData._id}`);
      const taskSynced = response.data?.success === true;
      
      if (taskSynced) {
        setFormData(prev => ({
          ...prev,
          googleTasksSync: {
            ...prev.googleTasksSync,
            enabled: true,
            syncStatus: 'synced',
            lastSyncDate: new Date()
          }
        }));
        
        enqueueSnackbar('Tarea sincronizada con Google Tasks exitosamente', { variant: 'success' });
      } else {
        enqueueSnackbar('La tarea no pudo ser sincronizada. Verifica la configuración.', { variant: 'warning' });
      }
    } catch (error) {
      console.error('Error al sincronizar con Google Tasks:', error);
      const errorMessage = error.response?.data?.error || 'Error al sincronizar con Google Tasks';
      enqueueSnackbar(errorMessage, { variant: 'error' });
    } finally {
      setSyncingToGoogle(false);
    }
  };

  const handleToggleGoogleSync = () => {
    setFormData((prev) => {
      const nextEnabled = !prev.googleTasksSync?.enabled;
      return {
        ...prev,
        googleTasksSync: {
          ...(prev.googleTasksSync || {}),
          enabled: nextEnabled,
          needsSync: nextEnabled ? true : Boolean(prev.googleTasksSync?.needsSync),
          syncStatus: nextEnabled ? 'pending' : (prev.googleTasksSync?.syncStatus || 'synced'),
        },
      };
    });
  };

  const Shell = isDetailShell ? TareaFormDetailShell : TareaFormDialogShell;
  const hasTools = typeof actionsToolbar === 'function';
  const footerOutside = isDetailShell;

  const toolsSlot = hasTools
    ? actionsToolbar({
      onAttach: handleFileChange,
      canGoogleSync: Boolean(isEditing && formData._id && !isGoogleCalendarReadonly),
      handleSyncToGoogle,
      syncingToGoogle,
      isDirty,
      googleTasksSync: formData.googleTasksSync,
    })
    : null;

  const footerEl = (
    <TareaFormFooter
      pinned={footerOutside}
      onSave={handleSubmit}
      saving={saving}
      disabled={isDetailShell && isEditing && !isGoogleCalendarReadonly && !isDirty}
      saveLabel={
        isGoogleCalendarReadonly
          ? (calendarHtmlLink ? 'Abrir en Google' : 'Cerrar')
          : (isEditing ? 'Actualizar' : 'Guardar')
      }
      showCancel={footerOutside || isGoogleCalendarReadonly}
      onCancel={(footerOutside || isGoogleCalendarReadonly) ? onClose : undefined}
      cancelLabel={isDirty ? 'Descartar' : 'Cerrar'}
    />
  );

  return (
    <Shell
      key={shellKey}
      open={open}
      onClose={isDetailShell ? handleDismiss : onClose}
      isMobile={isMobile}
      {...(isDetailShell
        ? { agendaView, desktopHalfScreen, embedded, footer: footerEl }
        : {})}
    >
        <TareaFormHeader onClose={footerOutside ? undefined : onClose}>
          {isGoogleCalendarReadonly && (
            <Alert
              severity="info"
              sx={{ mb: 1.5 }}
              action={calendarHtmlLink ? (
                <Button
                  color="inherit"
                  size="small"
                  endIcon={<OpenInNewIcon fontSize="small" />}
                  onClick={openInGoogleCalendar}
                >
                  Google
                </Button>
              ) : undefined}
            >
              Evento de Google Calendar (solo lectura).
              {calendarHtmlLink ? (
                <>
                  {' '}
                  <Link
                    component="button"
                    type="button"
                    variant="body2"
                    onClick={openInGoogleCalendar}
                    sx={{ verticalAlign: 'baseline' }}
                  >
                    Abrir en Google Calendar
                  </Link>
                </>
              ) : null}
            </Alert>
          )}

          {hasTools && (
            <Box sx={{ mb: 1.25 }}>
              {toolsSlot}
            </Box>
          )}

          {canSelectTipo && (
            <TareaFormTipoSelector
              value={formData.tipo || 'TAREA'}
              options={TAREA_FORM_TIPO_EVENTO_TAREA}
              onChange={(v) => {
                setFormData((prev) => ({ ...prev, tipo: v }));
                setErrors({});
              }}
              sx={{
                mb: 1.5,
                pr: footerOutside ? 0 : TAREA_FORM_HEADER_ACTION_GUTTER,
              }}
            />
          )}

          <Box sx={{ position: 'relative', ...(!canSelectTipo ? { pt: 1.35 } : null) }}>
            {!canSelectTipo && (
              <TareaFormTipoSelector
                value={formData.tipo || 'TAREA'}
                options={TAREA_FORM_TIPO_EVENTO_TAREA}
                readOnly
                sx={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  zIndex: 1,
                }}
              />
            )}
            <TareaFormHeaderTitleRow
              action={
                !hasTools && formData.tipo !== 'EVENTO' ? (
                  <TareaFormPriorityToggle
                    prioridad={formData.prioridad}
                    onChange={(value) => setFormData((prev) => ({ ...prev, prioridad: value }))}
                  />
                ) : null
              }
            >
              <TextField
                variant="standard"
                fullWidth
                placeholder="Agregar título"
                value={formData.titulo}
                onChange={handleChange('titulo')}
                error={!!errors.titulo}
                helperText={errors.titulo}
                required
                autoFocus={!isEditing && !isGoogleCalendarReadonly}
                disabled={isGoogleCalendarReadonly}
                InputProps={{ readOnly: isGoogleCalendarReadonly }}
                sx={{ flex: 1, minWidth: 0, ...tareaFormTitleFieldSx }}
              />
            </TareaFormHeaderTitleRow>
          </Box>
        </TareaFormHeader>

        <Box sx={{ px: 2 }}>
        <TareaFormAdvancedFields
          formData={formData}
          setFormData={isGoogleCalendarReadonly ? () => {} : setFormData}
          errors={errors}
          readOnly={isGoogleCalendarReadonly}
          objetivos={objetivos}
          objetivoId={objetivoId}
          showFechaInicio
          showSubtareas={!isGoogleCalendarReadonly}
          onCreateObjetivo={isGoogleCalendarReadonly ? undefined : () => setIsObjetivoFormOpen(true)}
          onToggleSubtarea={isGoogleCalendarReadonly ? undefined : handleToggleSubtarea}
          onAttach={isGoogleCalendarReadonly ? undefined : handleFileChange}
          currentUserId={user?.id || user?._id}
          onDelegateRequest={
            isGoogleCalendarReadonly
              ? undefined
              : (onDelegateRequest || (() => setDelegateOpen(true)))
          }
          showGoogleSyncToggle={!isGoogleCalendarReadonly}
          onToggleGoogleSync={isGoogleCalendarReadonly ? undefined : handleToggleGoogleSync}
        />

          <TareaFormAttachmentsSection
            archivos={formData.archivos}
            onRemove={removeFile}
          />
        </Box>

        {!footerOutside && footerEl}

      <Suspense fallback={null}>
        <ObjetivoForm
          open={isObjetivoFormOpen}
          onClose={() => setIsObjetivoFormOpen(false)}
          onSubmit={handleObjetivosubmit}
          isEditing={false}
        />
      </Suspense>

      {!onDelegateRequest ? (
        <TareaDelegateDialog
          open={delegateOpen}
          onClose={() => setDelegateOpen(false)}
          onSelect={(userSelected) => {
            const id = String(userSelected._id || userSelected.id);
            setFormData((prev) => {
              const existing = (prev.owners || []).map((o) => String(o?._id || o?.id || o));
              if (existing.includes(id)) return prev;
              return {
                ...prev,
                owners: [...(prev.owners || []), userSelected],
              };
            });
          }}
          excludeIds={[
            user?.id || user?._id,
            formData.usuario?._id || formData.usuario,
            ...(formData.owners || []).map((o) => o?._id || o?.id || o),
          ].filter(Boolean)}
        />
      ) : null}
    </Shell>
  );
};

export default TareaForm;
