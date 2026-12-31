import { useEffect } from 'react';
import { useRutinas } from '../context/RutinasContext.jsx';
import { useHabits } from '../../habits/context/HabitsContext.jsx';

/** Carga hábitos y rutinas, y crea el registro de hoy si falta (también al cambiar el día). */
export default function useEnsureTodayRutina() {
  const { today, ensureToday } = useRutinas();
  const { fetchHabits } = useHabits();

  useEffect(() => {
    fetchHabits().catch(() => {});
    // Si falla no hace falta insistir: hoy se muestra igual y se crea con la primera marca
    ensureToday().catch(() => {});
  }, [today, ensureToday, fetchHabits]);
}
