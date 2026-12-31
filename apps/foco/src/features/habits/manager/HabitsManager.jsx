import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { Box } from '@mui/material';
import { useResponsive } from '@shared/hooks';
import { useHabitRoutineCreateOption } from '../hooks/useHabitRoutineCreateOption.js';
import useRoutineAssignment from '../routines/useRoutineAssignment.js';
import HabitRoutineFormDialog from '../components/HabitRoutineFormDialog.jsx';
import { useHabits } from '../context/HabitsContext.jsx';
import { useRutinas } from '../../rutinas/context/RutinasContext.jsx';
import clienteAxios from '@shared/config/axios';
import EmergentWindow from '@shared/components/common/EmergentWindow';
import { generateHabitId } from '@shared/habits/form';
import { invalidateHabitsPreferencesCache, updateHabitChainsOnApi } from '../hooks/useHabitsPreferences.js';
import useHabitsPreferences from '../hooks/useHabitsPreferences.js';
import { DEFAULT_HABIT_SECTION, groupHabitsByRoutine, normalizeHabitStep, removeHabitFromChains, updateHabitChainLabel, generateChainId, isGroupedRoutineChain, getChainDisplayLabel } from '@shared/habits';
import { NEW_HABIT_CHAIN_VALUE, createNewRoutineAssignment, applyChainFormSave } from '../routines/index.js';
import { Z_INDEX } from '@shared/config/uiConstants';
import { DEFAULT_HABIT_CONFIG } from '@shared/habits/form';
import { DEFAULT_HABIT_ICON } from '@shared/utils/habitIcons';
import {
  getDefaultHabitConfig,
  getHabitConfig,
  normalizeManagerConfig,
} from '@shared/habits/form/habitsManagerUtils';
import HabitsManagerHabitPicker from './components/HabitsManagerHabitPicker';
import HabitsManagerDetail from './components/HabitsManagerDetail';
import HabitsManagerSidebarHeader from './components/HabitsManagerSidebarHeader';
import HabitsManagerRoutinesList from './components/HabitsManagerRoutinesList';
import HabitsManagerRoutineDetail from './components/HabitsManagerRoutineDetail';
import HabitsManagerCreateDialog from './components/HabitsManagerCreateDialog';
import HabitsManagerActionFooter from './components/HabitsManagerActionFooter';

/** Vista inicial al abrir el gestor: Rutinas (alternativa: 'habits'). */
const DEFAULT_MANAGER_MODE = 'routines';

const EMPTY_FORM = {
  label: '',
  icon: DEFAULT_HABIT_ICON,
  config: { ...DEFAULT_HABIT_CONFIG },
};

/**
 * `creating` muestra solo el diálogo de creación, con el gestor cerrado; al crear, `onCreated`
 * lo abre en el hábito o la rutina nuevos para completar el detalle.
 */
export const HabitsManager = ({
  open, onClose, creating = false, onCreatingClose, onCreated,
}) => {
  const { isMobile } = useResponsive();
  const {
    habits,
    loading,
    fetchHabits,
    addHabit,
    updateHabit,
    deleteHabit,
  } = useHabits();
  const { habitChains, prefsReady } = useHabitsPreferences();
  const { updateUserHabitPreference } = useRutinas();

  const [currentSection, setCurrentSection] = useState(DEFAULT_HABIT_SECTION);
  const [showAddForm, setShowAddForm] = useState(false);
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [selectedHabitId, setSelectedHabitId] = useState(null);
  const [habitsConfig, setHabitsConfig] = useState({});
  const [editDraft, setEditDraft] = useState(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [mobileRoutineListExpanded, setMobileRoutineListExpanded] = useState(false);
  const [managerMode, setManagerMode] = useState(DEFAULT_MANAGER_MODE);
  const habitsRef = useRef(habits);
  const editDraftHabitIdRef = useRef(null);
  const [editSessionKey, setEditSessionKey] = useState(0);
  const [selectedChainId, setSelectedChainId] = useState(null);
  const [routineDraft, setRoutineDraft] = useState(null);
  const [routineErrors, setRoutineErrors] = useState({});
  const [isSavingRoutine, setIsSavingRoutine] = useState(false);
  const [routineSessionKey, setRoutineSessionKey] = useState(0);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [isSavingCreate, setIsSavingCreate] = useState(false);

  const resetManagerState = useCallback(() => {
    setShowAddForm(false);
    setSelectedHabitId(null);
    setEditDraft(null);
    setFormData(EMPTY_FORM);
    setErrors({});
    setIsSavingEdit(false);
    setSelectedChainId(null);
    setRoutineDraft(null);
    setRoutineErrors({});
    setIsSavingRoutine(false);
    editDraftHabitIdRef.current = null;
  }, []);

  const bumpEditSession = useCallback(() => {
    setEditSessionKey((key) => key + 1);
  }, []);

  const bumpRoutineSession = useCallback(() => {
    setRoutineSessionKey((key) => key + 1);
  }, []);

  useEffect(() => {
    habitsRef.current = habits;
  }, [habits]);

  // `currentSection` es la clave donde está guardado el hábito elegido; no se muestra.
  const selectedHabit = useMemo(
    () => (habits[currentSection] || []).find((entry) => entry.id === selectedHabitId) || null,
    [habits, currentSection, selectedHabitId],
  );

  const routineChains = useMemo(
    () => (habitChains || []).filter(isGroupedRoutineChain),
    [habitChains],
  );

  const selectedChain = useMemo(
    () => routineChains.find((chain) => chain.id === selectedChainId) || null,
    [routineChains, selectedChainId],
  );

  const routineAssignment = useRoutineAssignment({
    habitChains,
    prefsReady,
    section: currentSection,
    habitId: showAddForm ? null : selectedHabit?.id,
    active: open,
    mode: showAddForm ? 'create' : 'edit',
  });

  const fetchHabitsConfig = useCallback(async () => {
    try {
      const response = await clienteAxios.get('/api/users/preferences/habits');
      const loadedConfig = response.data?.habits || {};
      const initializedConfig = { ...loadedConfig };

      Object.entries(habitsRef.current || {}).forEach(([sectionId, sectionHabits]) => {
        const habitList = Array.isArray(sectionHabits)
          ? sectionHabits
          : (sectionHabits && typeof sectionHabits === 'object'
            ? Object.values(sectionHabits)
            : []);

        habitList.forEach((habit) => {
          if (!habit?.id) return;
          if (!initializedConfig[sectionId]) {
            initializedConfig[sectionId] = {};
          }
          if (!initializedConfig[sectionId][habit.id]) {
            initializedConfig[sectionId][habit.id] = getDefaultHabitConfig(habit);
          }
        });
      });

      setHabitsConfig(initializedConfig);
    } catch (error) {
      console.error('[HabitsManager] Error al cargar configuraci?n:', error);
      setHabitsConfig({});
    }
  }, []);

  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!open) {
      if (wasOpenRef.current) {
        resetManagerState();
        setMobileRoutineListExpanded(false);
        setManagerMode(DEFAULT_MANAGER_MODE);
      }
      wasOpenRef.current = false;
      return undefined;
    }

    if (wasOpenRef.current) {
      return undefined;
    }

    let cancelled = false;

    (async () => {
      invalidateHabitsPreferencesCache();
      await fetchHabits();
      await fetchHabitsConfig();
      if (cancelled) return;
      bumpEditSession();
    })();

    wasOpenRef.current = true;

    return () => {
      cancelled = true;
    };
  }, [open, fetchHabits, fetchHabitsConfig, bumpEditSession, resetManagerState, currentSection]);

  useEffect(() => {
    if (!open || showAddForm || !selectedHabitId) {
      setEditDraft(null);
      editDraftHabitIdRef.current = null;
      return;
    }

    const habit = (habits[currentSection] || []).find((h) => h.id === selectedHabitId);
    if (!habit) return;

    const config = getHabitConfig(habitsConfig, currentSection, habit.id, habit);
    setEditDraft({
      label: habit.label,
      icon: habit.icon,
      config: normalizeManagerConfig(config),
    });
    editDraftHabitIdRef.current = selectedHabitId;
  }, [
    open,
    showAddForm,
    selectedHabitId,
    currentSection,
    habits,
    habitsConfig,
    editSessionKey,
  ]);

  const resetRoutineAssignment = routineAssignment.reset;

  useEffect(() => {
    if (!open || showAddForm || !selectedHabitId) return;
    resetRoutineAssignment();
  }, [editSessionKey, open, showAddForm, selectedHabitId, resetRoutineAssignment]);

  const handleDraftChange = useCallback((patch) => {
    setEditDraft((prev) => {
      if (prev) return { ...prev, ...patch };
      if (!selectedHabit) return prev;
      const config = normalizeManagerConfig(
        getHabitConfig(habitsConfig, currentSection, selectedHabit.id, selectedHabit),
      );
      return {
        label: selectedHabit.label,
        icon: selectedHabit.icon,
        config,
        ...patch,
      };
    });
  }, [selectedHabit, habitsConfig, currentSection]);

  const isEditDirty = useMemo(() => {
    if (!editDraft || !selectedHabit) return false;
    const savedConfig = normalizeManagerConfig(
      getHabitConfig(habitsConfig, currentSection, selectedHabit.id, selectedHabit),
    );
    return (
      editDraft.label !== selectedHabit.label
      || editDraft.icon !== selectedHabit.icon
      || JSON.stringify(editDraft.config) !== JSON.stringify(savedConfig)
      || routineAssignment.isDirty
    );
  }, [editDraft, selectedHabit, habitsConfig, currentSection, routineAssignment.isDirty]);

  const isRoutineDirty = useMemo(() => {
    if (!routineDraft || !selectedChain) return false;
    const savedSteps = (selectedChain.steps || []).map(normalizeHabitStep).filter(Boolean);
    const draftSteps = (routineDraft.steps || []).map(normalizeHabitStep).filter(Boolean);
    return (routineDraft.label || '').trim() !== (selectedChain.label || '').trim()
      || JSON.stringify(draftSteps) !== JSON.stringify(savedSteps);
  }, [routineDraft, selectedChain]);

  useEffect(() => {
    if (managerMode !== 'routines' || !selectedChainId) {
      setRoutineDraft(null);
      return;
    }
    const chain = routineChains.find((entry) => entry.id === selectedChainId);
    if (!chain) return;
    setRoutineDraft({
      label: chain.label || '',
      steps: (chain.steps || []).map(normalizeHabitStep).filter(Boolean),
    });
  }, [managerMode, selectedChainId, routineChains, routineSessionKey]);

  useEffect(() => {
    if (managerMode !== 'routines') return;
    if (selectedChainId && routineChains.some((chain) => chain.id === selectedChainId)) return;
    setSelectedChainId(routineChains[0]?.id || null);
  }, [managerMode, routineChains, selectedChainId]);

  useEffect(() => {
    if (!open || showAddForm || managerMode !== 'habits') return;

    if (selectedHabit) return;

    const first = groupHabitsByRoutine(habits, habitChains)[0]?.items[0];
    setSelectedHabitId(first?.habitId ?? null);
    if (first) setCurrentSection(first.section);
  }, [open, showAddForm, managerMode, selectedHabit, habits, habitChains]);

  const resetEditDraft = useCallback(() => {
    bumpEditSession();
  }, [bumpEditSession]);

  const handleConfigChange = useCallback(async (habitId, newConfig, sectionOverride = currentSection) => {
    const normalizedConfig = normalizeManagerConfig(newConfig);

    try {
      if (updateUserHabitPreference) {
        await updateUserHabitPreference(sectionOverride, habitId, normalizedConfig, true);
      } else {
        await clienteAxios.put('/api/users/preferences/habits', {
          habits: { [sectionOverride]: { [habitId]: normalizedConfig } },
          applyFrom: 'today',
        }, { params: { applyFrom: 'today' } });
        invalidateHabitsPreferencesCache();
      }

      setHabitsConfig((prev) => ({
        ...prev,
        [sectionOverride]: {
          ...(prev[sectionOverride] || {}),
          [habitId]: normalizedConfig,
        },
      }));
    } catch (error) {
      console.error('[HabitsManager] Error al guardar configuraci?n:', error);
      throw error;
    }
  }, [currentSection, updateUserHabitPreference]);

  const handleUpdateHabit = useCallback(async (habitId, label, extra = {}) => {
    const habit = (habits[currentSection] || []).find((h) => h.id === habitId);
    if (!habit) return;
    try {
      await updateHabit(habitId, currentSection, {
        label: label ?? habit.label,
        icon: extra.icon ?? habit.icon,
        activo: habit.activo !== undefined ? habit.activo : true,
      });
      await fetchHabits();
    } catch (error) {
      console.error('[HabitsManager] Error al actualizar h?bito:', error);
      throw error;
    }
  }, [habits, updateHabit, currentSection, fetchHabits]);

  const handleCancelEdit = useCallback(() => {
    resetEditDraft();
  }, [resetEditDraft]);

  const handleSaveEdit = useCallback(async () => {
    if (!selectedHabit || !editDraft) return;

    const trimmedLabel = (editDraft.label || '').trim();
    if (!trimmedLabel) {
      setErrors({ label: 'El nombre es requerido' });
      return;
    }
    const chainError = routineAssignment.validate();
    if (chainError) {
      setErrors({ chain: chainError });
      return;
    }
    setErrors({});

    const habitId = selectedHabit.id;
    const normalizedConfig = normalizeManagerConfig(editDraft.config);

    try {
      setIsSavingEdit(true);

      if (trimmedLabel !== selectedHabit.label || editDraft.icon !== selectedHabit.icon) {
        await handleUpdateHabit(habitId, trimmedLabel, { icon: editDraft.icon });
      }
      await handleConfigChange(habitId, normalizedConfig);

      await routineAssignment.persist(currentSection, habitId);

      await fetchHabits();
      await fetchHabitsConfig();
      bumpEditSession();
      onClose();
    } catch {
      // manejado arriba o en contexto
    } finally {
      setIsSavingEdit(false);
    }
  }, [
    selectedHabit,
    editDraft,
    currentSection,
    handleConfigChange,
    handleUpdateHabit,
    fetchHabits,
    fetchHabitsConfig,
    bumpEditSession,
    routineAssignment,
    onClose,
  ]);

  const handleManagerModeChange = useCallback((nextMode) => {
    if (nextMode === managerMode) return;
    const hasUnsaved = nextMode === 'routines' ? isEditDirty : isRoutineDirty;
    if (hasUnsaved && !window.confirm('Tienes cambios sin guardar. ?Descartarlos?')) {
      return;
    }
    setManagerMode(nextMode);
    setErrors({});
    setRoutineErrors({});
    setMobileRoutineListExpanded(false);
    if (nextMode === 'routines') {
      setShowAddForm(false);
      bumpRoutineSession();
    } else {
      setSelectedChainId(null);
      bumpEditSession();
    }
  }, [managerMode, isEditDirty, isRoutineDirty, bumpEditSession, bumpRoutineSession]);

  const handleRoutineDraftChange = useCallback((patch) => {
    setRoutineDraft((prev) => (prev ? { ...prev, ...patch } : prev));
    if (patch.label !== undefined && routineErrors.label) {
      setRoutineErrors((prev) => ({ ...prev, label: undefined }));
    }
    if (patch.steps !== undefined && routineErrors.steps) {
      setRoutineErrors((prev) => ({ ...prev, steps: undefined }));
    }
  }, [routineErrors]);

  const handleSaveRoutine = useCallback(async () => {
    if (!selectedChain || !routineDraft) return;
    const trimmedLabel = (routineDraft.label || '').trim();
    const steps = (routineDraft.steps || []).map(normalizeHabitStep).filter(Boolean);
    const nextErrors = {};
    if (!trimmedLabel) nextErrors.label = 'El nombre es requerido';
    if (steps.length < 2) nextErrors.steps = 'Selecciona al menos 2 hábitos';
    if (Object.keys(nextErrors).length > 0) {
      setRoutineErrors(nextErrors);
      return;
    }
    setRoutineErrors({});
    try {
      setIsSavingRoutine(true);
      const nextChains = (habitChains || [])
        .map((chain) => (
          chain.id === selectedChain.id
            ? { ...chain, label: trimmedLabel, steps }
            : chain
        ))
        .filter((chain) => Array.isArray(chain.steps) && chain.steps.length >= 2);
      await updateHabitChainsOnApi(nextChains);
      bumpRoutineSession();
      onClose();
    } catch {
      // manejado arriba
    } finally {
      setIsSavingRoutine(false);
    }
  }, [selectedChain, routineDraft, habitChains, bumpRoutineSession, onClose]);

  const handleDeleteRoutine = useCallback(async (chainId) => {
    if (!window.confirm('?Est?s seguro de que deseas eliminar esta rutina?')) return;
    try {
      const nextChains = (habitChains || []).filter((chain) => chain.id !== chainId);
      await updateHabitChainsOnApi(nextChains);
      setSelectedChainId(null);
      bumpRoutineSession();
    } catch {
      // manejado arriba
    }
  }, [habitChains, bumpRoutineSession]);

  const handleOpenCreateDialog = useCallback(() => {
    const hasUnsaved = managerMode === 'routines' ? isRoutineDirty : isEditDirty;
    if (hasUnsaved && !window.confirm('Tienes cambios sin guardar. ?Descartarlos?')) {
      return;
    }
    if (showAddForm) {
      setShowAddForm(false);
      setErrors({});
    }
    setCreateDialogOpen(true);
  }, [managerMode, isRoutineDirty, isEditDirty, showAddForm]);

  useEffect(() => {
    const handleHeaderAddButtonClick = (event) => {
      if (event.detail?.type === 'habit') {
        handleOpenCreateDialog();
      }
    };
    window.addEventListener('headerAddButtonClicked', handleHeaderAddButtonClick);
    return () => window.removeEventListener('headerAddButtonClicked', handleHeaderAddButtonClick);
  }, [handleOpenCreateDialog]);

  const closeCreateDialog = useCallback(() => {
    setCreateDialogOpen(false);
    onCreatingClose?.();
  }, [onCreatingClose]);

  const handleCreateDialogSave = useCallback(async ({ type, label, icon }) => {
    setIsSavingCreate(true);
    try {
      if (type === 'routines') {
        if (!prefsReady) return;
        const newId = generateChainId();
        const nextChains = [
          ...(habitChains || []),
          { id: newId, label, steps: [] },
        ];
        await updateHabitChainsOnApi(nextChains);
        setManagerMode('routines');
        setSelectedChainId(newId);
        bumpRoutineSession();
      } else {
        const targetSection = DEFAULT_HABIT_SECTION;
        let habitId = generateHabitId(label);
        let counter = 1;
        const baseId = habitId;
        while (habits[targetSection]?.some((h) => h.id === habitId)) {
          habitId = `${baseId}${counter}`;
          counter += 1;
        }

        const orden = habits[targetSection]?.length || 0;
        await addHabit(targetSection, {
          id: habitId,
          label,
          icon,
          activo: true,
          orden,
        });

        const defaultConfig = normalizeManagerConfig(DEFAULT_HABIT_CONFIG);

        if (updateUserHabitPreference) {
          await updateUserHabitPreference(targetSection, habitId, defaultConfig, true);
        } else {
          await clienteAxios.put('/api/users/preferences/habits', {
            habits: { [targetSection]: { [habitId]: defaultConfig } },
            applyFrom: 'today',
          }, { params: { applyFrom: 'today' } });
          invalidateHabitsPreferencesCache();
        }

        setManagerMode('habits');
        setCurrentSection(targetSection);
        setSelectedHabitId(habitId);
        bumpEditSession();
      }

      closeCreateDialog();
      onCreated?.();
      await fetchHabits();
      await fetchHabitsConfig();
    } catch {
      // manejado en contexto / API
    } finally {
      setIsSavingCreate(false);
    }
  }, [
    closeCreateDialog,
    onCreated,
    prefsReady,
    habitChains,
    bumpRoutineSession,
    habits,
    addHabit,
    updateUserHabitPreference,
    bumpEditSession,
    fetchHabits,
    fetchHabitsConfig,
  ]);

  const validateCreateForm = () => {
    const newErrors = {};
    const trimmedLabel = (formData.label || '').trim();
    if (!trimmedLabel) {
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

  const handleSaveCreate = async () => {
    if (!validateCreateForm()) return;

    const targetSection = DEFAULT_HABIT_SECTION;
    let habitId = generateHabitId(formData.label);
    let counter = 1;
    const baseId = habitId;
    while (habits[targetSection]?.some((h) => h.id === habitId)) {
      habitId = `${baseId}${counter}`;
      counter += 1;
    }

    try {
      const orden = habits[targetSection]?.length || 0;
      await addHabit(targetSection, {
        id: habitId,
        label: formData.label.trim(),
        icon: formData.icon,
        activo: true,
        orden,
      });

      const defaultConfig = normalizeManagerConfig(formData.config || DEFAULT_HABIT_CONFIG);

      if (updateUserHabitPreference) {
        await updateUserHabitPreference(targetSection, habitId, defaultConfig, true);
      } else {
        await clienteAxios.put('/api/users/preferences/habits', {
          habits: { [targetSection]: { [habitId]: defaultConfig } },
          applyFrom: 'today',
        }, { params: { applyFrom: 'today' } });
        invalidateHabitsPreferencesCache();
      }

      await routineAssignment.persist(targetSection, habitId);

      setShowAddForm(false);
      setFormData(EMPTY_FORM);
      setCurrentSection(targetSection);
      await fetchHabits();
      await fetchHabitsConfig();
      setSelectedHabitId(habitId);
      bumpEditSession();
      onClose();
    } catch {
      // manejado en contexto
    }
  };

  const handleDelete = async (habitId) => {
    if (!window.confirm('?Est?s seguro de que deseas eliminar este h?bito?')) return;
    try {
      await deleteHabit(habitId, currentSection);
      if (prefsReady) {
        const nextChains = removeHabitFromChains(habitChains, currentSection, habitId);
        await updateHabitChainsOnApi(nextChains);
      }
      setSelectedHabitId(null);
      await fetchHabitsConfig();
    } catch {
      // manejado en contexto
    }
  };

  const handleReorderRoutines = useCallback(async (orderedChainIds) => {
    if (!orderedChainIds?.length || !prefsReady) return;
    const visibleSet = new Set(orderedChainIds);
    const chainById = Object.fromEntries((habitChains || []).map((chain) => [chain.id, chain]));
    const reorderedVisible = orderedChainIds.map((id) => chainById[id]).filter(Boolean);
    let visibleIndex = 0;
    const nextChains = (habitChains || []).map((chain) => {
      if (!visibleSet.has(chain.id)) return chain;
      const next = reorderedVisible[visibleIndex];
      visibleIndex += 1;
      return next;
    });
    try {
      await updateHabitChainsOnApi(nextChains);
      bumpRoutineSession();
    } catch {
      // manejado en contexto
    }
  }, [habitChains, prefsReady, bumpRoutineSession]);

  const handleRoutineRenameSave = useCallback(async (label, currentConfig) => {
    const chainId = currentConfig?.chainId;
    if (chainId && chainId !== NEW_HABIT_CHAIN_VALUE && prefsReady) {
      const nextChains = updateHabitChainLabel(habitChains, chainId, label);
      await updateHabitChainsOnApi(nextChains);
    }
  }, [habitChains, prefsReady]);

  const {
    openCreateRoutineDialog,
    openEditRoutineDialog,
    routineDialogProps,
  } = useHabitRoutineCreateOption({
    onRoutineCreated: async ({ label }) => {
      const trimmedLabel = (label || '').trim();
      if (!trimmedLabel || !prefsReady) return;

      const nextConfig = {
        ...createNewRoutineAssignment(),
        label: trimmedLabel,
      };
      routineAssignment.setConfig(nextConfig);

      const section = currentSection;
      const habitId = showAddForm ? null : selectedHabit?.id;
      if (!habitId || !section) return;

      const nextChains = applyChainFormSave(habitChains, section, habitId, nextConfig);
      const created = nextChains.find(
        (chain) => chain.label === trimmedLabel
          && (chain.steps || []).some(
            (step) => step.section === section && step.habitId === habitId,
          ),
      );

      await updateHabitChainsOnApi(nextChains);

      if (created) {
        routineAssignment.setConfig({
          enabled: true,
          chainId: created.id,
          label: created.label || trimmedLabel,
          linkedSteps: [],
        });
      }
    },
    onRoutineEdited: async ({ label }) => {
      const current = routineAssignment.config;
      const nextConfig = { ...current, label };
      routineAssignment.setConfig(nextConfig);
      if (current.chainId && current.chainId !== NEW_HABIT_CHAIN_VALUE) {
        await handleRoutineRenameSave(label, nextConfig);
      }
    },
  });

  const detailMode = managerMode === 'routines'
    ? (selectedChain ? 'edit' : 'empty')
    : (showAddForm ? 'create' : (selectedHabit ? 'edit' : 'empty'));

  const footerSaveActive = useMemo(() => {
    if (detailMode === 'empty') return false;
    if (managerMode === 'habits') {
      if (detailMode === 'create') return Boolean((formData?.label || '').trim());
      return isEditDirty;
    }
    const steps = (routineDraft?.steps || []).map(normalizeHabitStep).filter(Boolean);
    return isRoutineDirty
      && Boolean((routineDraft?.label || '').trim())
      && steps.length >= 2;
  }, [
    detailMode,
    managerMode,
    formData?.label,
    isEditDirty,
    routineDraft,
    isRoutineDirty,
  ]);

  const renderActionFooter = () => (
    <HabitsManagerActionFooter
      managerMode={managerMode}
      detailMode={detailMode}
      saving={managerMode === 'habits' ? isSavingEdit : isSavingRoutine}
      saveActive={footerSaveActive}
      canDelete={managerMode === 'habits' || routineChains.length > 1}
      onSave={managerMode === 'habits'
        ? (detailMode === 'create' ? handleSaveCreate : handleSaveEdit)
        : handleSaveRoutine}
      onDelete={managerMode === 'habits'
        ? () => handleDelete(selectedHabit?.id)
        : () => handleDeleteRoutine(selectedChainId)}
      deleteAriaLabel={managerMode === 'habits' ? 'Eliminar hábito' : 'Eliminar rutina'}
    />
  );

  const renderModeHeader = () => (
    <HabitsManagerSidebarHeader
      mode={managerMode}
      onChange={handleManagerModeChange}
      disabled={loading}
      onAddClick={handleOpenCreateDialog}
      edge="top"
    />
  );

  const handleSelectRoutine = (chainId) => {
    if (chainId === selectedChainId) return;
    if (isRoutineDirty && !window.confirm('Tienes cambios sin guardar. ?Descartarlos?')) {
      return;
    }
    bumpRoutineSession();
    setRoutineErrors({});
    setSelectedChainId(chainId);
  };

  const routineTabOptions = routineChains.map((chain) => ({
    value: chain.id,
    label: getChainDisplayLabel(chain, habits),
  }));

  const handleSelectHabit = (id, sectionId) => {
    if (id === selectedHabitId && sectionId === currentSection && !showAddForm) return;
    if (isEditDirty && !window.confirm('Tienes cambios sin guardar. ?Descartarlos?')) {
      return;
    }
    bumpEditSession();
    setShowAddForm(false);
    setErrors({});
    setCurrentSection(sectionId);
    setSelectedHabitId(id);
    const habit = (habits[sectionId] || []).find((h) => h.id === id);
    if (habit && !habitsConfig[sectionId]?.[id]) {
      const defaultConfig = getDefaultHabitConfig(habit);
      setHabitsConfig((prev) => ({
        ...prev,
        [sectionId]: {
          ...(prev[sectionId] || {}),
          [id]: defaultConfig,
        },
      }));
    }
  };

  const renderHabitPicker = () => (
    <HabitsManagerHabitPicker
      habits={habits}
      habitChains={habitChains}
      selectedSection={currentSection}
      selectedHabitId={showAddForm ? null : selectedHabitId}
      onSelectHabit={handleSelectHabit}
      onAddHabit={handleOpenCreateDialog}
      loading={loading}
    />
  );

  const renderSelectorList = () => (
    managerMode === 'habits' ? (
      renderHabitPicker()
    ) : (
      <HabitsManagerRoutinesList
        habitChains={habitChains}
        habits={habits}
        selectedChainId={selectedChainId}
        loading={loading}
        isMobile={isMobile}
        listExpanded={mobileRoutineListExpanded}
        onToggleListExpanded={setMobileRoutineListExpanded}
        onSelect={handleSelectRoutine}
        onReorder={handleReorderRoutines}
      />
    )
  );

  const renderSidebar = () => (
    <>
      {renderModeHeader()}
      {renderSelectorList()}
    </>
  );

  return (
    <>
    <EmergentWindow
      open={open}
      onClose={onClose}
      title="Hábitos y rutinas"
      maxWidth="md"
      zIndex={Z_INDEX.modalOverlay}
      bodySx={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
      footer={renderActionFooter()}
    >
        <Box
          sx={{
            flex: 1,
            display: 'flex',
            flexDirection: { xs: 'column', md: 'row' },
            minHeight: 0,
            overflow: 'hidden',
          }}
        >
          {!isMobile && (
            <Box
              sx={{
                width: managerMode === 'habits' ? '42%' : '35%',
                minWidth: managerMode === 'habits' ? 300 : 220,
                maxWidth: managerMode === 'habits' ? 380 : 280,
                display: 'flex',
                flexDirection: 'column',
                minHeight: 0,
                borderRight: 1,
                borderColor: 'divider',
                flexShrink: 0,
                bgcolor: 'background.default',
              }}
            >
              {renderSidebar()}
            </Box>
          )}

          <Box
            sx={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              minHeight: 0,
              minWidth: 0,
              overflow: 'hidden',
            }}
          >
            {isMobile && renderModeHeader()}

            {isMobile && managerMode === 'habits' && (
              <Box
                sx={{
                  height: 'min(38vh, 300px)',
                  display: 'flex',
                  flexDirection: 'column',
                  flexShrink: 0,
                  minHeight: 0,
                  borderBottom: 1,
                  borderColor: 'divider',
                }}
              >
                {renderHabitPicker()}
              </Box>
            )}

            <Box
              sx={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                minHeight: 0,
                minWidth: 0,
                overflow: 'hidden',
              }}
            >
            {managerMode === 'habits' ? (
            <HabitsManagerDetail
              mode={detailMode}
              habit={selectedHabit}
              editDraft={editDraft}
              formData={formData}
              errors={errors}
              habitsConfig={habitsConfig}
              currentSection={currentSection}
              loading={loading}
              saving={isSavingEdit}
              isDirty={isEditDirty}
              onFormChange={(patch) => setFormData((prev) => ({ ...prev, ...patch }))}
              onDraftChange={handleDraftChange}
              onConfigChange={(newConfig) => {
                if (showAddForm) {
                  setFormData((prev) => ({ ...prev, config: newConfig }));
                } else if (editDraft) {
                  setEditDraft((prev) => (prev ? { ...prev, config: normalizeManagerConfig(newConfig) } : prev));
                }
              }}
              onSaveCreate={handleSaveCreate}
              onSaveEdit={handleSaveEdit}
              onDelete={handleDelete}
              onAddClick={handleOpenCreateDialog}
              habits={habits}
              habitChains={habitChains}
              chainConfig={routineAssignment.config}
              onChainConfigChange={routineAssignment.setConfig}
              onRoutineRenameSave={handleRoutineRenameSave}
              onCreateRoutine={openCreateRoutineDialog}
              onEditRoutine={openEditRoutineDialog}
              hideFooter
            />
            ) : (
            <HabitsManagerRoutineDetail
              chainId={selectedChainId}
              draft={routineDraft}
              habits={habits}
              habitChains={habitChains}
              loading={loading}
              saving={isSavingRoutine}
              isDirty={isRoutineDirty}
              canDelete={routineChains.length > 1}
              onDraftChange={handleRoutineDraftChange}
              onSave={handleSaveRoutine}
              onDelete={handleDeleteRoutine}
              errors={routineErrors}
              hideFooter
              isMobile={isMobile}
              routineOptions={routineTabOptions}
              onSelectRoutine={handleSelectRoutine}
            />
            )}
            </Box>
          </Box>
        </Box>
    </EmergentWindow>
    <HabitRoutineFormDialog {...routineDialogProps} zIndex={Z_INDEX.modalOverlay + 1} />
    <HabitsManagerCreateDialog
      open={createDialogOpen || creating}
      onClose={closeCreateDialog}
      onSave={handleCreateDialogSave}
      saving={isSavingCreate}
      initialType={creating ? 'habits' : managerMode}
      zIndex={Z_INDEX.modalOverlay + 1}
    />
    </>
  );
};
