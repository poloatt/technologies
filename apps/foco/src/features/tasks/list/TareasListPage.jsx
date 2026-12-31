import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { addDays } from 'date-fns';
import { Box, Typography } from '@mui/material';
import { TASK_HORIZON_COPY } from '@shared/copy/agendaTerminology';
import { hubSectionTitleSx } from '@shared/styles/hubSectionStyles';
import { SplitScreen } from '@shared/components/common';
import { useRutinas } from '../../rutinas/context/RutinasContext.jsx';
import { getUpcomingItems } from '@shared/utils/recurringTurns';
import ObjetivosDialogHost from '../../objetivos/ObjetivosDialogHost';
import { RutinaDateHeroBar, RutinasPanel } from '../../rutinas';
import TaskDragProvider from '../drag/TaskDragProvider';
import SwipePanels from './SwipePanels';
import TareasTable from './TareasTable';
import { useTareasPageController } from './useTareasPageController';
import useDaySwipe from './useDaySwipe';
import { useMoveTarea } from './useMoveTarea';
import { useTareasPageView } from './useTareasPageView';
import TareasPageOverlays from './TareasPageOverlays';

const AgendaCalendarPage = React.lazy(() => import('../../agenda/AgendaCalendarPage'));
const TareaDetailPopup = React.lazy(() => import('./TareaDetailPopup'));

function TaskHorizonColumnHeader({ label }) {
  return (
    <Box sx={{ mb: 1, px: { xs: 0.5, sm: 0 }, flexShrink: 0 }}>
      <Typography variant="subtitle2" sx={{ ...hubSectionTitleSx, mb: 0 }}>
        {label}
      </Typography>
    </Box>
  );
}

const dayContentSx = {
  flex: 1, minHeight: 0, width: '100%', display: 'flex', flexDirection: 'column',
};

const scrollContainerSx = {
  display: 'flex',
  flexDirection: 'column',
  flex: 1,
  minHeight: 0,
  pt: { xs: 1, sm: 0.5 },
  pb: 0,
  // En móvil llega hasta el borde de la pantalla: los paneles vecinos asoman por ahí
  mx: { xs: -1, sm: 0 },
  px: 1,
  overflow: 'hidden',
};

const scrollableColumnSx = {
  flex: 1,
  display: 'flex',
  flexDirection: 'column',
  overflow: 'hidden',
  minHeight: 0,
};

function taskKey(tarea) {
  return String(tarea?._id ?? tarea?.id ?? '');
}

/**
 * Lista Now/Later. Separada de la ruta para que en vista agenda NO monte
 * useTareasPageController (evita doble useScopedUndoHandler con AgendaCalendarPage).
 */
function TareasListPageContent() {
  const controller = useTareasPageController();
  const [desktopOpenTask, setDesktopOpenTask] = useState(null);

  const {
    isFetching,
    objetivos,
    refetchObjetivos,
    isMobile,
    tareasPorEstado,
    tareasLuego,
    tareasBacklog,
    luegoDay,
    luegoFromToday,
    otherDay,
    isPastDay,
    isFetchingDay,
    tareasTableCommonProps,
    isFormOpen,
    setIsFormOpen,
    editingTarea,
    isGoogleTasksConfigOpen,
    setIsGoogleTasksConfigOpen,
    selectedTareas,
    handleDeactivateMultiSelect,
    handleFormSubmit,
    createWithHistory,
    updateWithHistory,
    deleteWithHistory,
  } = controller;

  // Rutinas vive en el carrusel: al extenderlo ocupa el lugar de la lista de tareas. Solo su
  // botón lo abre o lo cierra; cambiar de día conserva el estado en que esté.
  const location = useLocation();
  const { viewDate, setViewDate } = useRutinas();
  const [rutinasOpen, setRutinasOpen] = useState(Boolean(location.state?.openRutinas));
  const openRutinas = useCallback(() => setRutinasOpen(true), []);
  const closeRutinas = useCallback(() => setRutinasOpen(false), []);

  const listaDelDiaProps = {
    otherDay,
    dia: tareasPorEstado,
    // Un día pasado es un registro: se lee de corrido
    sinSecciones: isPastDay,
    isFetching: otherDay ? isFetchingDay : isFetching,
  };
  const luegoProps = {
    luego: tareasLuego,
    luegoDay,
    luegoFromToday,
    // Mirando el pasado, lo que viene queda a mano pero plegado
    luegoCollapsed: isPastDay,
    isFetchingLuego: isFetching,
  };

  const swipeRef = useDaySwipe(useCallback(
    (step) => setViewDate(addDays(viewDate, step)),
    [setViewDate, viewDate],
  ));

  const moveTarea = useMoveTarea({ updateWithHistory, onUpdateEstado: tareasTableCommonProps.onUpdateEstado });

  const closeDesktopTask = useCallback(() => setDesktopOpenTask(null), []);

  const openFromAhora = useCallback((tarea) => {
    setDesktopOpenTask({ tarea, sourceView: 'ahora' });
  }, []);

  const openFromLuego = useCallback((tarea) => {
    setDesktopOpenTask({ tarea, sourceView: 'luego' });
  }, []);

  const openFromBacklog = useCallback((tarea) => {
    setDesktopOpenTask({ tarea, sourceView: 'backlog' });
  }, []);

  const openKey = desktopOpenTask ? taskKey(desktopOpenTask.tarea) : null;
  const openSource = desktopOpenTask?.sourceView ?? null;

  const freshDesktopTarea = useMemo(() => {
    if (!openKey) return null;
    const list = {
      ahora: () => Object.values(tareasPorEstado).flat(),
      luego: () => getUpcomingItems(tareasLuego),
      backlog: () => tareasBacklog,
    }[openSource]();
    return list.find((t) => taskKey(t) === openKey) || null;
  }, [openKey, openSource, tareasPorEstado, tareasLuego, tareasBacklog]);
  const resolvedDesktopTarea = freshDesktopTarea || desktopOpenTask?.tarea || null;

  useEffect(() => {
    if (!isMobile && openKey && !freshDesktopTarea) setDesktopOpenTask(null);
  }, [isMobile, openKey, freshDesktopTarea]);

  useEffect(() => {
    if (isMobile) setDesktopOpenTask(null);
  }, [isMobile]);

  const detailPopupSharedProps = useMemo(() => ({
    objetivos,
    onSubmit: tareasTableCommonProps.onSubmit,
    onObjetivosUpdate: tareasTableCommonProps.onObjetivosUpdate,
    onDelete: tareasTableCommonProps.onDelete,
    updateWithHistory: tareasTableCommonProps.updateWithHistory,
    onUpdateEstado: tareasTableCommonProps.onUpdateEstado,
    onRefreshData: tareasTableCommonProps.onRefreshData,
  }), [objetivos, tareasTableCommonProps]);

  const renderDesktopDetail = () => (
    <Suspense fallback={null}>
      <TareaDetailPopup
        open
        onClose={closeDesktopTask}
        tarea={resolvedDesktopTarea}
        embedded
        {...detailPopupSharedProps}
      />
    </Suspense>
  );

  return (
    <Box
      ref={swipeRef}
      sx={{
        px: { xs: 1, sm: 2, md: 3 },
        width: '100%',
        flex: 1,
        minHeight: 0,
        // Aprovecha el margen inferior del layout: lo de abajo queda junto a la navegación
        mb: { xs: -1, sm: 0 },
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <Box
        sx={{
          width: '100%',
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <Box sx={{ px: { xs: 0, sm: 1 }, flexShrink: 0 }}>
          <RutinaDateHeroBar />
        </Box>
        {/* Recorta el contenido, que se mueve al pasar de día (useDaySwipe) */}
        <Box sx={scrollContainerSx} aria-busy={isFetching}>
          <Box data-day-content sx={dayContentSx}>
            <TaskDragProvider onMove={moveTarea}>
              {isMobile ? (
                <Box sx={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
                  {rutinasOpen ? (
                    <RutinasPanel onCollapse={closeRutinas} />
                  ) : (
                    <TareasTable
                      {...tareasTableCommonProps}
                      onExpandRutinas={openRutinas}
                      {...listaDelDiaProps}
                      {...(isPastDay ? null : { ...luegoProps, backlog: tareasBacklog })}
                    />
                  )}
                </Box>
              ) : (
                <SplitScreen
                  detail={desktopOpenTask ? renderDesktopDetail() : null}
                  detailSide="end"
                  start={rutinasOpen ? (
                    <RutinasPanel onCollapse={closeRutinas} />
                  ) : (
                    <SwipePanels
                      initialKey="dia"
                      panels={[
                        {
                          key: 'backlog',
                          label: TASK_HORIZON_COPY.backlog,
                          content: (
                            <>
                              <TaskHorizonColumnHeader label={TASK_HORIZON_COPY.backlog} />
                              <Box sx={scrollableColumnSx}>
                                <TareasTable
                                  {...tareasTableCommonProps}
                                  backlog={tareasBacklog}
                                  isFetchingLuego={isFetching}
                                  suppressDetailPopup
                                  onOpenTarea={openFromBacklog}
                                  showHabitCarousel={false}
                                />
                              </Box>
                            </>
                          ),
                        },
                        {
                          key: 'dia',
                          label: otherDay ? TASK_HORIZON_COPY.dia : TASK_HORIZON_COPY.hoy,
                          content: (
                            <>
                              <TaskHorizonColumnHeader label={otherDay ? TASK_HORIZON_COPY.dia : TASK_HORIZON_COPY.hoy} />
                              <Box sx={scrollableColumnSx}>
                                <TareasTable
                                  {...tareasTableCommonProps}
                                  suppressDetailPopup
                                  onOpenTarea={openFromAhora}
                                  onExpandRutinas={openRutinas}
                                  {...listaDelDiaProps}
                                />
                              </Box>
                            </>
                          ),
                        },
                      ]}
                    />
                  )}
                  end={(
                    <>
                      <TaskHorizonColumnHeader label={TASK_HORIZON_COPY.luego} />
                      <Box sx={scrollableColumnSx}>
                        <TareasTable
                          {...tareasTableCommonProps}
                          {...luegoProps}
                          suppressDetailPopup
                          onOpenTarea={openFromLuego}
                          showHabitCarousel={!otherDay}
                        />
                      </Box>
                    </>
                  )}
                />
              )}
            </TaskDragProvider>
          </Box>
        </Box>

        <TareasPageOverlays
          isMobile={isMobile}
          isFormOpen={isFormOpen}
          setIsFormOpen={setIsFormOpen}
          editingTarea={editingTarea}
          objetivos={objetivos}
          refetchObjetivos={refetchObjetivos}
          handleFormSubmit={handleFormSubmit}
          createWithHistory={createWithHistory}
          updateWithHistory={updateWithHistory}
          deleteWithHistory={deleteWithHistory}
          isGoogleTasksConfigOpen={isGoogleTasksConfigOpen}
          setIsGoogleTasksConfigOpen={setIsGoogleTasksConfigOpen}
          selectedTareas={selectedTareas}
          onDeactivateMultiSelect={handleDeactivateMultiSelect}
        />
      </Box>
    </Box>
  );
}

export function TareasListPage() {
  const pageView = useTareasPageView();
  return (
    <>
      {/* Agenda monta su propio usePageWithHistory; no montar el de la lista. */}
      {pageView === 'agenda' ? (
        <Suspense fallback={null}>
          <AgendaCalendarPage />
        </Suspense>
      ) : <TareasListPageContent />}
      <ObjetivosDialogHost />
    </>
  );
}

export default TareasListPage;
