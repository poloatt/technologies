/**
 * @shared/habits/domain — lógica pura (Node-safe).
 */
export { getRutinaFranjaItems } from './getRutinaFranjaItems.js';
export { resolveRutinaForDate } from './resolveRutinaForDate.js';
export { toPlainRutinaSnapshot, plainCloneDeep } from './plainRutinaSnapshot.js';
export { computeRutinaToggleValue } from './toggleHabitCompletion.js';
export { persistRutinaItemToggle } from './persistRutinaItemToggle.js';
export {
  computeCarouselToggleValue,
  computeFranjaToggleValue,
  computeNextHabitValue,
  isFranjaCompleted,
  habitRequiresExpandedCarouselToggle,
  resolveLastCompletedFranja,
} from './habitToggleUtils.js';
export {
  getHabitItemValue,
  isHabitValueObject,
  rutinaItemValuesDiffer,
  isHabitCompletedForHistorial,
  isHabitMarkedCompleteForConfig,
  isHabitHorarioCompleted,
  isHabitFullyCompletedToday,
  isDailyMultiFranjaConfig,
  resolveCompletedDailyFranjas,
  resolveDoneFranjaBadges,
  resolveHistoricalDoneFranjaBadges,
  isHabitPartiallyCompletedToday,
  buildEmptyHabitCompletionValue,
  ensureHabitCompletionShape,
  getHabitCompletionSlotCount,
  getHabitCompletedSlotCount,
} from './habitCompletionUtils.js';

export {
  resolveCarouselItemConfig,
  resolveRutinaItemConfig,
  resolveEffectiveDailyHorarios,
} from './resolveRutinaItemConfig.js';

export {
  getHabitId,
  habitIdsMatch,
  findHabitIndexInSection,
  HABIT_SECTIONS,
  DEFAULT_HABIT_SECTION,
  getHabitSectionItemIds,
  getCarouselSectionItemIds,
  findUserHabit,
  hasCustomHabitsStructure,
  getHabitSectionKeys,
  LEGACY_HABIT_SECTION_ITEM_IDS,
  DEFAULT_HABIT_ITEM_CONFIG,
} from './habitSectionIds.js';

export { getHabitDisplayLabel, LEGACY_HABIT_TOOLTIPS } from './habitDisplayLabels.js';

export {
  resolveItemVisibility,
  resolveItemVisibilityByCadence,
  shouldShowRutinaItem,
} from './resolveItemVisibility.js';

export { buildHistoricalFranjaMigrationPayload, withHistoricalFranjas } from './migrateHistoricalRutinaFranjas.js';
export { buildHabitSectionLabelsMap } from './buildHabitSectionLabelsMap.js';
export {
  resolveHabitSections,
} from './resolveHabitSections.js';
export { getRutinaPeriodStart, getRutinaPeriodEnd } from './rutinaPeriodBounds.js';

export {
  isHabitAdvanceable,
  resolveAdvanceTarget,
  getCompletionTurnDay,
  buildAdvancedTurns,
  isTurnAdvanced,
  getAdvancedDoneDay,
  getDoneTodayMessage,
} from './habitAdvanceUtils.js';

export {
  resolveDoneTodayTurn,
  resolveActiveQuotaForDay,
  resolveFlexibleQuotaForDay,
  resolveDayLinkedQuota,
  mergeHistorialUpToDate,
  buildPreviewRutinaForDate,
  buildDraftRutinaForDate,
  getRutinaDraftId,
  isRutinaDraftId,
  getRutinaDayKey,
  resolveEffectiveRutinaView,
  getHistorialDatesForItem,
  isEntryDayLinked,
  shouldHideNotTodayBucket,
  shouldHideFlexibleLuegoProjections,
} from './resolveRutinaDayView.js';

export {
  ROUTINE_CHIP_LABEL,
  normalizeHabitStep,
  stepsEqual,
  generateChainId,
  findChainForHabit,
  getChainStepIndex,
  resolveRoutineDisplayName,
  resolveHabitChainContext,
  enrichEntryWithChainContext,
  buildManagerHabitListItems,
  groupHabitsIntoDisplayRows,
  groupEntriesIntoDisplayRows,
  getRutinaStackSortableId,
  resolveDisplayRowSortableId,
  reorderFlatEntriesByDisplayRowDnD,
  removeHabitFromChains,
  applyChainFormSave,
  buildChainFormState,
  groupHabitsByRoutine,
  getChainDisplayLabel,
  resolveStackRoutineLabel,
  buildChainSelectOptions,
  updateHabitChainLabel,
  NEW_HABIT_CHAIN_VALUE,
  validateHabitChains,
  isGroupedRoutineChain,
  isEntryGroupedRoutineChain,
} from './habitChainUtils.js';

export {
  getCarouselItemsForMode,
  getCarouselAhoraItems,
  getCarouselLuegoItems,
} from '../engine/agendaHabitCarouselItems.js';

export {
  getCarouselCompletedTodayItems,
  isFlexiblePeriodic,
  getPeriodicCarouselMode,
  resolveFlexiblePeriodicPlan,
  shouldShowInTracker,
} from '../engine/habitVisibilityEngine.js';
