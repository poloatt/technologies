// Exportar hooks personalizados (usar named exports cuando corresponde)
export * from './useActionHistory.js';
export * from './useAPI.js';
export * from './useAppDetection.js';
export * from './useContratoExpansion.js';
export { default as useDebounce } from './useDebounce.js';
export * from './useScopedUndo.js';
export * from './useLocalPreservationState.js';
export * from './useOptimisticUpdate.js';
export * from './usePerformanceOptimizer.js';
export * from './useRelationalData.js';
export { default as useResponsive } from './useResponsive.js';
export { default as useKeyboardInset, measureKeyboardInset, resolveKeyboardAwareInset, KEYBOARD_OPEN_THRESHOLD, MIN_VISIBLE_HEIGHT_FOR_FOOTER } from './useKeyboardInset.js';
export { default as useHorizontalDragScroll } from './useHorizontalDragScroll.js';
export { default as usePwaInstall, isStandalonePwa, isPwaInstallDismissed, dismissPwaInstall } from './usePwaInstall.js';
export * from './useStatusOptimizer.js';
export * from './useTimezone.js';