import React, { useState, useEffect, useCallback } from 'react';

import {

  Dialog,

  DialogContent,

  Box,

  Typography,

  Button,

} from '@mui/material';

import { useHabits, useRutinas } from '@shared/context';

import { DEFAULT_HABIT_ICON } from '@shared/utils/habitIcons';

import { useResponsive, useRoutineAssignment } from '@shared/hooks';

import {

  tareaFormDialogPaperSx,

  TareaFormHeader,

  TareaFormFooter,

  HabitFormTitleField,

  TASK_FORM_HORIZONTAL_PX,

} from '@shared/components/forms/tareaFormUi';

import HabitFormFields from '@shared/components/habits/HabitFormFields.jsx';

import { DEFAULT_HABIT_CONFIG, normalizeHabitConfig, saveHabitFromForm } from '@shared/habits/form';
import { DEFAULT_HABIT_SECTION, removeHabitFromChains } from '@shared/habits';
import { updateHabitChainsOnApi } from '@shared/hooks/useHabitsPreferences';
import useHabitsPreferences from '@shared/hooks/useHabitsPreferences';
import { RoutineAssignmentFields } from '@shared/components/habits/routines';
import HabitChainAfterPicker from '@shared/components/habits/HabitChainAfterPicker.jsx';

import { normalizeTimeOfDay } from '@shared/utils/timeOfDayUtils';



const DEFAULT_ICON = DEFAULT_HABIT_ICON;



const HabitFormDialog = ({ open, onClose, editingHabit = null, editingSection = null, initialDraft = null }) => {

  const { isMobile } = useResponsive();

  const { habits, addHabit, updateHabit, deleteHabit, fetchHabits } = useHabits();
  const { updateUserHabitPreference, rutina } = useRutinas();
  const { habitChains, prefsReady } = useHabitsPreferences();



  const [formData, setFormData] = useState({

    label: '',

    section: DEFAULT_HABIT_SECTION,

    icon: DEFAULT_ICON,

  });



  const [config, setConfig] = useState(DEFAULT_HABIT_CONFIG);

  const [errors, setErrors] = useState({});

  const [isSaving, setIsSaving] = useState(false);

  const editingHabitId = editingHabit?.id || editingHabit?._id || null;
  const isEditing = Boolean(editingHabit && editingSection);

  const routineAssignment = useRoutineAssignment({
    habitChains,
    prefsReady,
    section: formData.section,
    habitId: isEditing ? editingHabitId : null,
    active: open,
    mode: isEditing ? 'edit' : 'create',
  });



  useEffect(() => {

    if (!open) return;



    if (editingHabit && editingSection) {

      setFormData({

        label: editingHabit.label || '',

        section: editingSection,

        icon: editingHabit.icon || DEFAULT_ICON,

      });



      const habitId = editingHabit.id || editingHabit._id;

      const habitConfig = habitId ? rutina?.config?.[editingSection]?.[habitId] : null;

      setConfig(normalizeHabitConfig(habitConfig || DEFAULT_HABIT_CONFIG));

    } else {

      setFormData({

        label: initialDraft?.label || '',

        section: initialDraft?.section || DEFAULT_HABIT_SECTION,

        icon: DEFAULT_ICON,

      });

      setConfig({ ...DEFAULT_HABIT_CONFIG });

    }

    setErrors({});

  }, [open, editingHabit, editingSection, initialDraft, rutina]);



  const validateForm = () => {

    const newErrors = {};

    if (!formData.label?.trim()) {

      newErrors.label = 'El nombre es requerido';

    }

    if (!formData.icon) {

      newErrors.icon = 'Debe seleccionar un icono';

    }

    const chainError = routineAssignment.validate();
    if (chainError) {
      newErrors.chain = chainError;
    }

    setErrors(newErrors);

    return Object.keys(newErrors).length === 0;

  };



  const handleSave = async () => {

    if (!validateForm()) return;



    setIsSaving(true);

    try {

      let habitId;

      if (editingHabit && editingSection) {

        habitId = editingHabit.id || editingHabit._id;

        const normalizedConfig = normalizeHabitConfig(config);

        const habitPayload = {

          label: formData.label.trim(),

          icon: formData.icon,

          activo: editingHabit.activo !== undefined ? editingHabit.activo : true,

        };



        await updateHabit(habitId, editingSection, habitPayload);

        await updateUserHabitPreference?.(editingSection, habitId, normalizedConfig, true);

      } else {

        habitId = await saveHabitFromForm({

          label: formData.label,

          section: formData.section,

          icon: formData.icon,

          config,

          habits,

          addHabit,

          updateUserHabitPreference,

          fetchHabits,

        });

      }



      if (prefsReady && habitId) {
        await routineAssignment.persist(formData.section, habitId);
      }



      if (editingHabit) {

        await fetchHabits();

      }



      onClose();

    } catch (error) {

      console.error('[HabitFormDialog] Error al guardar hábito:', error);

      setErrors({

        submit: error.response?.data?.error || error.message || 'Error al guardar el hábito. Por favor, intenta nuevamente.',

      });

    } finally {

      setIsSaving(false);

    }

  };



  const handleConfigChange = useCallback((newConfig) => {

    setConfig((prev) => ({

      ...prev,

      ...newConfig,

      horarios: normalizeTimeOfDay(

        newConfig.horarios !== undefined ? newConfig.horarios : prev.horarios,

      ),

    }));

  }, []);

  const handleDelete = async () => {
    if (!isEditing) return;

    const habitId = editingHabit.id || editingHabit._id;
    const habitLabel = (formData.label || editingHabit.label || 'este hábito').trim();

    if (!window.confirm(`¿Eliminar el hábito "${habitLabel}"?`)) return;

    setIsSaving(true);
    try {
      await deleteHabit(habitId, editingSection);

      if (prefsReady) {
        const nextChains = removeHabitFromChains(habitChains, editingSection, habitId);
        await updateHabitChainsOnApi(nextChains);
      }

      await fetchHabits();
      onClose();
    } catch (error) {
      console.error('[HabitFormDialog] Error al eliminar hábito:', error);
      setErrors({
        submit: error.response?.data?.error || error.message || 'Error al eliminar el hábito',
      });
    } finally {
      setIsSaving(false);
    }
  };



  return (

    <>

    <Dialog

      open={open}

      onClose={onClose}

      maxWidth="sm"

      fullWidth

      fullScreen={isMobile}

      PaperProps={{

        sx: {

          ...tareaFormDialogPaperSx(isMobile),

          display: 'flex',

          flexDirection: 'column',

        },

      }}

    >

      <DialogContent sx={{ flex: 1, minHeight: 0, overflowY: 'auto', py: 0, px: 0 }}>

        <TareaFormHeader onClose={onClose}>

          <Box sx={{ px: TASK_FORM_HORIZONTAL_PX, pt: 0.5, pb: 0.5 }}>

            <HabitFormTitleField

              value={formData.label}

              onChange={(e) => setFormData((prev) => ({ ...prev, label: e.target.value }))}

              icon={formData.icon}

              onIconChange={(icon) => setFormData((prev) => ({ ...prev, icon }))}

              placeholder="Nombre del hábito"

              error={!!errors.label}

              iconError={!!errors.icon}

              helperText={errors.label}

              autoFocus

            />

          </Box>

          <Box sx={{ px: TASK_FORM_HORIZONTAL_PX, pb: 1 }}>
            <HabitFormFields
              section={formData.section}
              icon={formData.icon}
              onIconChange={(icon) => setFormData((prev) => ({ ...prev, icon }))}
              config={config}
              onConfigChange={handleConfigChange}
              errors={errors}
              showIconPicker={false}
              showCadence
            />
          </Box>

          <Box sx={{ px: TASK_FORM_HORIZONTAL_PX, pb: 0.5 }}>
            <RoutineAssignmentFields
              config={routineAssignment.config}
              onChange={routineAssignment.setConfig}
              habitChains={habitChains}
              habits={habits}
              currentSection={formData.section}
              currentHabitId={editingHabitId}
              error={errors.chain}
              showPicker={false}
            />
          </Box>

          {routineAssignment.config.enabled && (
            <Box sx={{ px: TASK_FORM_HORIZONTAL_PX, pb: 1 }}>
              <HabitChainAfterPicker
                habits={habits}
                habitChains={habitChains}
                linkedSteps={routineAssignment.config.linkedSteps || []}
                excludeSection={formData.section}
                excludeHabitId={editingHabit?.id || editingHabit?._id || null}
                onChange={(linkedSteps) => routineAssignment.setConfig({
                  ...routineAssignment.config,
                  linkedSteps,
                })}
                flat
              />
            </Box>
          )}

        </TareaFormHeader>



        <Box sx={{ px: TASK_FORM_HORIZONTAL_PX, pb: 1 }}>

          {errors.submit && (

            <Typography variant="caption" color="error" sx={{ display: 'block', mt: 1 }}>

              {errors.submit}

            </Typography>

          )}

        </Box>



      </DialogContent>

      <TareaFormFooter
        pinned
        onSave={handleSave}
        saving={isSaving}
        saveLabel={isSaving ? 'Guardando...' : (isEditing ? 'Guardar cambios' : 'Agregar hábito')}
        leftAction={isEditing ? (
          <Button
            color="error"
            size="small"
            onClick={handleDelete}
            disabled={isSaving}
            sx={{ textTransform: 'none' }}
          >
            Eliminar hábito
          </Button>
        ) : null}
      />

    </Dialog>

    </>

  );

};



export default HabitFormDialog;

