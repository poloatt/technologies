import { useMemo } from 'react';
import {
  getCarouselItemsForMode,
} from '@shared/habits';

/**
 * Filtra items del carrusel según modo Ahora/Luego (misma lógica que el panel de rutinas).
 * @param {'ahora'|'luego'} mode
 */
export default function useHabitCarouselItems(mode, {
  rutinaHoy,
  sectionIconsMap,
  habits,
  currentTimeOfDay,
  habitsPreferences = null,
  habitChains = [],
  customSections = [],
  allRutinas = [],
}) {
  const pendingItems = useMemo(() => {
    if (habitsPreferences === null) return [];
    return getCarouselItemsForMode(mode, {
      rutinaHoy,
      sectionIconsMap,
      habits,
      currentTimeOfDay,
      habitsPreferences: habitsPreferences || {},
      habitChains,
      customSections,
      allRutinas,
    });
  }, [
    mode,
    rutinaHoy,
    sectionIconsMap,
    habits,
    currentTimeOfDay,
    habitsPreferences,
    habitChains,
    customSections,
    allRutinas,
  ]);

  return {
    pendingItems,
    carouselItems: pendingItems,
    shouldUseInfiniteCarousel: false,
  };
}
