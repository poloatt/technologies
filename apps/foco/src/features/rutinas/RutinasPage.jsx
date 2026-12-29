import React from 'react';
import { Box } from '@mui/material';
import RutinaDayView from './RutinaDayView';
import RutinaDayFeed from './views/feed/RutinaDayFeed';
import RutinaDayStatus from './components/RutinaDayStatus';
import { RutinaForm } from './dialogs/RutinaForm';
import { HabitsManager } from '../habits/manager';
import HabitFormDialog from '@shared/components/HabitFormDialog';
import useRutinaDay from './hooks/useRutinaDay';
import { useRutinasPageController } from './hooks/useRutinasPageController';
import {
  rutinaPageMainSx,
  getRutinaPageContentShellSx,
  rutinaPageScrollSx,
} from '@shared/styles/rutinaPageStyles';

function RutinaSingleDay({ day }) {
  const { rutina, isPreview, readOnly, loading, failed, retry } = useRutinaDay(day);
  if (loading) return <RutinaDayStatus failed={failed} onRetry={retry} />;
  return <RutinaDayView rutina={rutina} readOnly={readOnly} isPreview={isPreview} />;
}

const RutinasWithContext = () => {
  const {
    day,
    editMode,
    rutinaToEdit,
    habitsManagerOpen,
    setHabitsManagerOpen,
    habitFormOpen,
    setHabitFormOpen,
    handleCloseForm,
    isMobileOrTablet,
  } = useRutinasPageController();

  return (
    <Box component="main" className="page-main-content" sx={rutinaPageMainSx}>
      {isMobileOrTablet && !editMode ? (
        <RutinaDayFeed />
      ) : (
        <Box sx={{
          ...getRutinaPageContentShellSx(isMobileOrTablet),
          flex: 1,
          minHeight: 0,
          py: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: 0,
        }}
        >
          <Box sx={rutinaPageScrollSx(isMobileOrTablet)}>
            {editMode ? (
              <RutinaForm
                open
                onClose={handleCloseForm}
                initialData={rutinaToEdit}
                isEditing={!!rutinaToEdit}
              />
            ) : (
              <RutinaSingleDay day={day} />
            )}
          </Box>
        </Box>
      )}

      <HabitsManager
        open={habitsManagerOpen}
        onClose={() => setHabitsManagerOpen(false)}
      />

      <HabitFormDialog
        open={habitFormOpen}
        onClose={() => setHabitFormOpen(false)}
      />
    </Box>
  );
};

const Rutinas = () => <RutinasWithContext />;

export default Rutinas;
