import { useEffect } from 'react';
import clienteAxios from '@shared/config/axios';
import { useRutinas } from './features/rutinas/context/RutinasContext.jsx';
import { useHabits } from './features/habits/context/HabitsContext.jsx';
import { fetchHabitsPreferencesFromApi } from './features/habits/hooks/useHabitsPreferences.js';
import { prefetchTasksForList } from './features/tasks/hooks/useTasksForList';
import { prefetchTasksForCalendar } from './features/tasks/hooks/useTasksForCalendar';
import { startGoogleQuickSync } from './features/tasks/google/googleQuickSync';
import { prefetchObjetivosLight } from './features/tasks/hooks/useObjetivosLight';

/**
 * Precarga y consulta rápida a Google mientras Foco está en uso.
 * Sin `user` no pide nada: la app única lo pasa solo en las rutas de Foco.
 */
export function useFocoSession(user) {
  const { fetchRutinas } = useRutinas();
  const { fetchHabits } = useHabits();

  // Precarga inmediata (en paralelo con el chunk de la ruta principal) de los datos críticos
  // del carrusel de hábitos y la lista de tareas para evitar el waterfall al entrar a Foco.
  useEffect(() => {
    if (!user) return undefined;
    import('./pages/Tareas').catch(() => {});
    fetchHabits().catch(() => {});
    fetchRutinas().catch(() => {});
    fetchHabitsPreferencesFromApi().catch(() => {});
    prefetchTasksForList(false);

    const warmSecondary = () => {
      prefetchTasksForCalendar(null, 'week', true);
      prefetchObjetivosLight();
      import('./features/objetivos/ObjetivosDialog').catch(() => {});
    };
    const ric = typeof window !== 'undefined' && window.requestIdleCallback;
    const id = ric
      ? window.requestIdleCallback(warmSecondary, { timeout: 1500 })
      : setTimeout(warmSecondary, 300);
    return () => {
      if (ric && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(id);
      } else {
        clearTimeout(id);
      }
    };
  }, [user, fetchHabits, fetchRutinas]);

  const userId = user?.id || user?._id;
  useEffect(() => {
    if (!userId) return undefined;
    return startGoogleQuickSync({
      request: () => clienteAxios.post('/api/google-tasks/sync/quick').then(({ data }) => data),
      onChange: () => window.dispatchEvent(new CustomEvent('tareasChanged')),
    });
  }, [userId]);
}
