import React, { Suspense, useMemo, useState } from 'react';
import {
  Paper,
  Box,
  Stack,
  Skeleton,
  IconButton,
  Tooltip,
  Typography,
} from '@mui/material';
import UnfoldMoreIcon from '@mui/icons-material/UnfoldMore';
import { useResponsive } from '@shared/hooks';
import {
  addDays, addMonths, format, isBefore, isSameDay, isSameMonth, isThisMonth, isThisWeek, isToday,
} from 'date-fns';
import { es } from 'date-fns/locale';
import { getNormalizedToday, parseAPIDate } from '@shared/utils/dateUtils';
import AdaptiveSections from './AdaptiveSections';
import SwipePanels from './SwipePanels';
import DraggableTaskRow from '../drag/DraggableTaskRow';
import { TaskDropPanel, TaskDropRanges } from '../drag/TaskDropZone';
import TareaActionsPopover from './TareaActionsPopover';
import { useToggleTareaCompletion } from './useToggleTareaCompletion';
import { HabitCarouselAhora, HabitCarouselLuego } from '../../habits';
import { RutinaDayStrip } from '../../rutinas';

const TareaDetailPopup = React.lazy(() => import('./TareaDetailPopup'));
import {
  formatTaskWeekday,
  getAgendaSortKey,
  getUpcomingRanges,
  isTaskArchived,
  parseTaskDate,
} from '@shared/utils/agendaRules';
import { BACKLOG_TARGET } from '../utils/taskDrop.js';
import { isUpcomingOpenByDefault, readUpcomingChoices, saveUpcomingChoices } from '../utils/upcomingSections.js';
import { getUpcomingGroupCopy, PLANNED_TURN_COPY, TASK_HORIZON_COPY } from '@shared/copy/agendaTerminology';
import { getUpcomingItems, isPlannedTurn } from '@shared/utils/recurringTurns';
import { getDefaultListRangeDates } from '../../../domain/agendaHorizons';
import { CADENCIA_WEEK_STARTS_ON } from '@shared/habits';
import { normalizeTaskList } from '@shared/utils/taskListUtils';
import TaskList from '../components/TaskList.jsx';
import TaskGroupSection from '../components/TaskGroupSection.jsx';
import TaskStatusSection from '../components/TaskStatusSection.jsx';
import {
  getTaskSurfaceTokens,
  getTaskListStackSx,
} from '@shared/styles/taskListStyles';
import { rutinaRoutineGroupPillSx } from '../../rutinas/styles/rutinaPageStyles.js';

const WEEK_OPTS = { weekStartsOn: CADENCIA_WEEK_STARTS_ON };

/** Grupo del archivo al que pertenece una tarea, según su fecha. */
const getPeriodoArchivo = (tarea) => {
  const fechaReferencia = parseTaskDate(
    tarea?.fechaVencimiento || tarea?.fechaFin || tarea?.vencimiento || tarea?.dueDate || tarea?.fecha ||
    tarea?.fechaInicio || tarea?.inicio || tarea?.start
  );

  if (!fechaReferencia) return 'SIN FECHA';
  if (isToday(fechaReferencia)) return 'HOY';

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (isBefore(fechaReferencia, today) && isThisWeek(fechaReferencia, WEEK_OPTS)) return 'ESTA SEMANA';
  if (isBefore(fechaReferencia, today) && isThisMonth(fechaReferencia)) return 'ESTE MES';
  if (isBefore(fechaReferencia, addMonths(today, -3))) return 'ÚLTIMO TRIMESTRE';
  if (isBefore(fechaReferencia, addMonths(today, -12))) return 'ÚLTIMO AÑO';
  return 'MÁS ANTIGUO';
};

const ORDEN_PERIODOS = ['HOY', 'ESTA SEMANA', 'ESTE MES', 'ÚLTIMO TRIMESTRE', 'ÚLTIMO AÑO', 'MÁS ANTIGUO', 'SIN FECHA'];

/** 'ESTA SEMANA' → 'Esta semana' (los títulos de sección van como en Caja). */
const periodoLabel = (periodo) => periodo.charAt(0) + periodo.slice(1).toLowerCase();

const ordenarTareas = (tareas) => tareas.sort((a, b) => {
  const aRef = getAgendaSortKey(a);
  const bRef = getAgendaSortKey(b);
  if (!aRef && !bRef) return 0;
  if (!aRef) return 1;
  if (!bRef) return -1;
  return aRef - bRef;
});

/** Días que abarca un tramo de «Luego»: «4 – 10 ene». El último llega hasta donde alcanza la lista. */
const formatTramo = ({ desde, hasta }) => {
  const day = (date, pattern = 'd MMM') => format(date, pattern, { locale: es });
  if (!hasta) return `hasta el ${day(getDefaultListRangeDates().to)}`;
  if (isSameDay(desde, hasta)) return day(hasta, 'EEE d MMM');
  return `${day(desde, isSameMonth(desde, hasta) ? 'd' : 'd MMM')} – ${day(hasta)}`;
};

/** «4 – 10 ene · 3 + 2 previstos» */
const formatTramoCount = (grupo) => {
  const previstos = grupo.tareas.filter(isPlannedTurn).length;
  const reales = grupo.tareas.length - previstos;
  const total = [reales || null, previstos ? PLANNED_TURN_COPY.count(previstos) : null].filter(Boolean).join(' + ');
  return `${formatTramo(grupo)} · ${total}`;
};

/** Tramos en los que el día de la semana basta para saber la fecha. */
const TRAMOS_CERCANOS = ['siguiente', 'semana', 'semanaProxima'];
const SIN_TAREAS = [];
const SECTION_GAP_PX = 8;

/** Hoy se abre en lo pendiente; en otro día también interesa lo que se completó. */
const getSeccionesIniciales = (otherDay) => ({
  eventos: true, retrasadas: false, pendientes: true, completadas: Boolean(otherDay), canceladas: false,
});

const listScrollSx = {
  flex: 1,
  minHeight: 0,
  overflowY: 'auto',
  overflowX: 'hidden',
  '&::-webkit-scrollbar': { width: { xs: '4px', sm: '8px' } },
  '&::-webkit-scrollbar-track': { backgroundColor: 'rgba(0,0,0,0.1)' },
  '&::-webkit-scrollbar-thumb': { backgroundColor: 'rgba(0,0,0,0.2)', borderRadius: '4px' },
  '&::-webkit-scrollbar-thumb:hover': { backgroundColor: 'rgba(0,0,0,0.3)' },
};

/**
 * Lista de tareas. Según lo que recibe:
 * - `dia`: eventos, retrasadas, pendientes, completadas y canceladas del día que se mira, en una lista corrida
 *   que solo agrupa las secciones que no caben. Con `sinSecciones` no agrupa nunca;
 * - `luego`: lo que viene después, siempre en subsecciones por cercanía. Con `dia`, va en un panel al costado;
 * - `backlog`: pendientes sin fecha. Con `dia`, va en un panel al otro costado;
 * - `isArchive`: `tareas` completadas y canceladas, por antigüedad.
 */
const TareasTable = ({
  tareas,
  dia = null,
  sinSecciones = false,
  luego = null,
  /** Día (YYYY-MM-DD) desde el que se cuenta `luego`, y si es hoy: su primer grupo es «Mañana». */
  luegoDay = null,
  luegoFromToday = true,
  /** Todo plegado, sin tener en cuenta ni guardar lo que el usuario abre o cierra. */
  luegoCollapsed = false,
  isFetchingLuego = false,
  backlog = null,
  onSubmit,
  onObjetivosUpdate,
  onDelete,
  onUpdateEstado,
  isArchive = false,
  showValues,
  updateWithHistory,
  isMultiSelectMode = false,
  selectedTareas = [],
  onSelectTarea,
  onRefreshData,
  showHabitCarousel = true,
  isFetching = false,
  objetivos = [],
  suppressDetailPopup = false,
  onOpenTarea,
  onExpandRutinas,
  /** Día (YYYY-MM-DD) que se está viendo cuando no es hoy. */
  otherDay = null,
}) => {
  const [openTareaId, setOpenTareaId] = useState(null);
  const [seccionesAbiertas, setSeccionesAbiertas] = useState(() => getSeccionesIniciales(otherDay));
  const [luegoElegidas, setLuegoElegidas] = useState(readUpcomingChoices);
  const [actionsMenu, setActionsMenu] = useState(null); // { tarea, anchorEl }
  const { isMobile, theme } = useResponsive();

  const toggleCompletion = useToggleTareaCompletion({ updateWithHistory, onUpdateEstado, onRefreshData });

  // Al cambiar de día, las secciones vuelven a su estado inicial. En el mismo render, no en un
  // efecto: si no, el día aparece un instante con las secciones del anterior.
  const vista = otherDay ?? 'hoy';
  const [vistaPrevia, setVistaPrevia] = useState(vista);
  if (vista !== vistaPrevia) {
    setVistaPrevia(vista);
    setSeccionesAbiertas(getSeccionesIniciales(otherDay));
  }

  const { layoutBg } = getTaskSurfaceTokens(theme);
  const stackTokens = getTaskListStackSx(isMobile);

  const renderHabitCarousel = () => (
    <Box
      sx={{
        ...rutinaRoutineGroupPillSx,
        width: '100%',
        overflow: 'hidden',
        display: 'flex',
        alignItems: 'center',
        gap: 0.5,
        pl: 2,
        pr: onExpandRutinas ? 0.75 : 2,
        py: 0.25,
      }}
    >
      <Box sx={{ flex: 1, minWidth: 0 }}>
        {otherDay ? <RutinaDayStrip key={otherDay} day={otherDay} /> : null}
        {!otherDay && dia ? (
          <HabitCarouselAhora
            variant="iconsRow"
            showDividers={false}
            mobile={isMobile}
            dense={!isMobile}
          />
        ) : null}
        {!otherDay && !dia ? (
          <HabitCarouselLuego
            variant="iconsRow"
            showDividers={false}
            mobile={isMobile}
            dense={!isMobile}
          />
        ) : null}
      </Box>
      {onExpandRutinas ? (
        <Tooltip title="Ver rutinas">
          <IconButton
            size="small"
            onClick={onExpandRutinas}
            aria-label="Ver rutinas"
            aria-expanded={false}
            sx={{ flexShrink: 0, color: 'text.secondary' }}
          >
            <UnfoldMoreIcon sx={{ fontSize: '1.1rem' }} />
          </IconButton>
        </Tooltip>
      ) : null}
    </Box>
  );

  const archivadas = useMemo(
    () => (isArchive ? normalizeTaskList((tareas || []).filter(isTaskArchived)) : SIN_TAREAS),
    [isArchive, tareas],
  );

  const findTarea = (id) => [
    ...archivadas,
    ...Object.values(dia || {}).flat(),
    ...getUpcomingItems(luego),
    ...(backlog || []),
  ].find((t) => String(t._id || t.id) === String(id));

  const handleToggleTarea = (tareaId) => {
    if (typeof onOpenTarea === 'function') {
      const tarea = findTarea(tareaId);
      if (tarea) onOpenTarea(tarea);
      return;
    }
    setOpenTareaId((prevId) => (prevId === tareaId ? null : tareaId));
  };

  const handleOpenActions = (tarea, anchorEl, position) => {
    setActionsMenu({ tarea, anchorEl, position });
  };

  const handleCloseActions = () => setActionsMenu(null);

  const openTarea = !suppressDetailPopup && openTareaId
    ? findTarea(openTareaId)
    : null;

  const renderTaskPopup = () => {
    if (suppressDetailPopup || !openTarea) return null;
    return (
      <Suspense fallback={null}>
        <TareaDetailPopup
          open={!!openTarea}
          onClose={() => setOpenTareaId(null)}
          tarea={openTarea}
          objetivos={objetivos}
          onSubmit={onSubmit}
          onObjetivosUpdate={onObjetivosUpdate}
          onDelete={onDelete}
          updateWithHistory={updateWithHistory}
          onUpdateEstado={onUpdateEstado}
          onRefreshData={onRefreshData}
        />
      </Suspense>
    );
  };

  const renderActionsPopover = () => (
    <TareaActionsPopover
      open={Boolean(actionsMenu?.anchorEl && actionsMenu?.tarea)}
      anchorEl={actionsMenu?.anchorEl || null}
      position={actionsMenu?.position}
      onClose={handleCloseActions}
      tarea={actionsMenu?.tarea || null}
      onEdit={(tarea) => {
        handleCloseActions();
        handleToggleTarea(tarea?._id || tarea?.id);
      }}
      onDelete={onDelete}
      updateWithHistory={updateWithHistory}
      onUpdateEstado={onUpdateEstado}
      onRefreshData={onRefreshData}
    />
  );

  const commonRowProps = {
    isArchive,
    showValues,
    isMultiSelectMode,
    selectedTareas,
    onSelectTarea,
    onToggleOpen: handleToggleTarea,
    onOpenActions: handleOpenActions,
    onToggleComplete: isArchive ? undefined : toggleCompletion,
    isMobile,
  };

  // En móvil, un día pasado se muestra solo: no hay adónde arrastrar
  const canDrag = !(sinSecciones && isMobile);
  const getRowProps = (dragFrom) => (
    canDrag ? { ...commonRowProps, Row: DraggableTaskRow, dragFrom } : commonRowProps
  );

  const gruposArchivo = useMemo(() => {
    const grupos = new Map();
    archivadas.forEach((tarea) => {
      const periodo = getPeriodoArchivo(tarea);
      grupos.set(periodo, [...(grupos.get(periodo) || []), tarea]);
    });
    return ORDEN_PERIODOS
      .filter((periodo) => grupos.has(periodo))
      .map((periodo) => ({ periodo, items: ordenarTareas(grupos.get(periodo)) }));
  }, [archivadas]);

  const rootSx = {
    display: 'flex',
    flexDirection: 'column',
    flex: 1,
    minHeight: 0,
    height: '100%',
  };

  const renderSeccion = ({ key, title, items, rowProps }) => {
    const expanded = seccionesAbiertas[key];
    return (
      <TaskStatusSection
        title={title}
        tareas={items}
        isMobile={isMobile}
        expanded={expanded}
        onToggle={() => setSeccionesAbiertas((prev) => ({ ...prev, [key]: !expanded }))}
        rowProps={rowProps}
      />
    );
  };

  /** Lista corrida; una sección solo se agrupa si es larga y no cabe en la pantalla. */
  const renderSecciones = (secciones, vacio, rowProps) => (
    <AdaptiveSections
      sections={secciones.map((seccion) => ({ rowProps, ...seccion }))}
      renderGrouped={renderSeccion}
      gap={SECTION_GAP_PX}
      sx={listScrollSx}
    >
      {secciones.every(({ items }) => items.length === 0) ? vacio : null}
    </AdaptiveSections>
  );

  const renderVacio = (texto) => (
    <Typography variant="body2" color="text.secondary" sx={{ py: 3, textAlign: 'center' }}>
      {texto}
    </Typography>
  );

  const renderCargando = () => (
    <Stack spacing={stackTokens.spacing} role="status" aria-label="Cargando tareas">
      {[0, 1, 2].map((idx) => (
        <Paper
          key={idx}
          elevation={0}
          sx={{
            bgcolor: layoutBg,
            borderRadius: 1.5,
            border: '1px solid',
            borderColor: 'divider',
            px: 1.5,
            py: 1.25,
            display: 'flex',
            alignItems: 'center',
            gap: 1.25,
          }}
        >
          <Skeleton variant="text" width={idx === 0 ? 110 : 80} height={20} animation="wave" />
          <Skeleton variant="rounded" width={24} height={18} animation="wave" />
        </Paper>
      ))}
    </Stack>
  );

  // Archivo: lista completa scrolleable (sin acordeón).
  if (isArchive) {
    return (
      <>
        <Box sx={rootSx}>
          <Box sx={listScrollSx}>
            <Stack spacing={stackTokens.spacing} sx={{ pb: stackTokens.pb }}>
              {isFetching && archivadas.length === 0 ? renderCargando() : null}
              {gruposArchivo.map(({ periodo, items }) => (
                <TaskGroupSection
                  key={periodo}
                  title={periodoLabel(periodo)}
                  count={items.length}
                  isMobile={isMobile}
                >
                  <TaskList tareas={items} rowProps={commonRowProps} />
                </TaskGroupSection>
              ))}
            </Stack>
          </Box>
        </Box>
        {renderTaskPopup()}
        {renderActionsPopover()}
      </>
    );
  }

  /** Eventos, retrasadas y pendientes arriba; completadas y, debajo, canceladas, contra el borde inferior. */
  const renderListaDia = () => {
    const rowProps = getRowProps('dia');
    const secciones = [
      { key: 'eventos', title: 'Eventos', items: dia.eventos },
      {
        key: 'retrasadas',
        title: 'Retrasadas',
        items: dia.retrasadas,
        rowProps: { ...rowProps, showDelay: true },
      },
      { key: 'pendientes', title: 'Pendientes', items: dia.pendientes },
      { key: 'completadas', title: 'Completadas', items: dia.completadas, atBottom: true },
      { key: 'canceladas', title: 'Canceladas', items: dia.canceladas, atBottom: true },
    ];
    const abiertas = secciones.filter(({ atBottom }) => !atBottom).flatMap(({ items }) => items);
    const cerradas = secciones.filter(({ atBottom }) => atBottom).flatMap(({ items }) => items);
    if (sinSecciones && abiertas.length + cerradas.length > 0) {
      return (
        <Box sx={{ ...listScrollSx, display: 'flex', flexDirection: 'column' }}>
          <TaskList
            floating
            label={TASK_HORIZON_COPY.dia}
            tareas={abiertas}
            rowProps={rowProps}
            sx={{ flexShrink: 0 }}
          />
          <TaskList
            floating
            label="Completadas y canceladas"
            tareas={cerradas}
            rowProps={rowProps}
            sx={{ flexShrink: 0, mt: 'auto' }}
          />
        </Box>
      );
    }
    return renderSecciones(
      secciones, isFetching ? renderCargando() : renderVacio('Sin tareas ni eventos este día'), rowProps,
    );
  };

  const renderDia = () => {
    const day = otherDay ? parseAPIDate(otherDay) : getNormalizedToday();
    const label = otherDay ? formatTaskWeekday(day, { withMonth: true }) : 'Hoy';
    return (
      <TaskDropPanel target={{ key: 'dia', label, desde: day, hasta: day }} disabled={sinSecciones}>
        {renderListaDia()}
      </TaskDropPanel>
    );
  };

  const isLuegoOpen = (key) => (luegoCollapsed
    ? Boolean(seccionesAbiertas[key])
    : luegoElegidas[key] ?? isUpcomingOpenByDefault(key, luego.map((grupo) => grupo.key)));

  const toggleLuego = (key) => {
    const abierta = !isLuegoOpen(key);
    if (luegoCollapsed) {
      setSeccionesAbiertas((prev) => ({ ...prev, [key]: abierta }));
      return;
    }
    const elegidas = { ...luegoElegidas, [key]: abierta };
    setLuegoElegidas(elegidas);
    saveUpcomingChoices(elegidas);
  };

  /** Lo que viene después, siempre en subsecciones plegables. */
  const renderListaLuego = () => (
    <Box sx={listScrollSx}>
      {luego.length === 0
        ? (isFetchingLuego ? renderCargando() : renderVacio('Nada para más adelante'))
        : null}
      <Stack spacing={stackTokens.spacing} sx={{ pb: stackTokens.pb }}>
        {luego.map((grupo) => {
          const { key, tareas: items, repeticiones, desde, hasta } = grupo;
          // El mes va en la fila solo si el título abarca más de uno
          const withMonth = !hasta || !isSameMonth(desde, hasta);
          const title = getUpcomingGroupCopy(grupo, { fromToday: luegoFromToday });
          const sectionDay = key === 'siguiente' && luegoDay ? addDays(parseAPIDate(luegoDay), 1) : undefined;
          return (
            <TaskGroupSection
              key={key}
              title={title}
              count={formatTramoCount(grupo)}
              isMobile={isMobile}
              collapsible
              expanded={isLuegoOpen(key)}
              onToggle={() => toggleLuego(key)}
            >
              <TaskList
                floating
                label={title}
                tareas={items}
                rowProps={{
                  ...getRowProps('luego'),
                  sectionDay,
                  formatDay: (date) => formatTaskWeekday(date, { withMonth }),
                }}
                getRowProps={(tarea) => {
                  const repeticion = repeticiones?.get(tarea);
                  return { repeticion: repeticion && { ...repeticion, cerca: TRAMOS_CERCANOS.includes(key) } };
                }}
              />
            </TaskGroupSection>
          );
        })}
      </Stack>
    </Box>
  );

  const renderLuego = () => {
    const targets = getUpcomingRanges(parseAPIDate(luegoDay)).map((range) => ({
      ...range,
      label: getUpcomingGroupCopy(range, { fromToday: luegoFromToday }),
      hint: range.hasta ? formatTramo(range) : `desde el ${format(range.desde, 'd MMM', { locale: es })}`,
    }));
    return <TaskDropRanges targets={targets}>{renderListaLuego()}</TaskDropRanges>;
  };

  const renderBacklog = () => {
    const filas = (
      <TaskList
        floating
        label={TASK_HORIZON_COPY.backlog}
        tareas={backlog}
        rowProps={{ ...getRowProps(BACKLOG_TARGET), showObjetivo: true }}
      />
    );
    return (
      <TaskDropPanel target={{ key: BACKLOG_TARGET, label: TASK_HORIZON_COPY.backlog }}>
        <Box sx={listScrollSx}>
          {backlog.length === 0
            ? (isFetchingLuego ? renderCargando() : renderVacio('Sin tareas en el backlog'))
            : null}
          {backlog.length > 0 && (dia ? (
            <TaskGroupSection title={TASK_HORIZON_COPY.backlog} count={backlog.length} isMobile={isMobile}>
              {filas}
            </TaskGroupSection>
          ) : filas)}
        </Box>
      </TaskDropPanel>
    );
  };

  const renderContenido = () => {
    if (!dia) return backlog ? renderBacklog() : renderLuego();
    if (!luego) return renderDia();
    return (
      <SwipePanels
        peek
        initialKey="dia"
        panels={[
          ...(backlog ? [{ key: 'backlog', label: TASK_HORIZON_COPY.backlog, content: renderBacklog() }] : []),
          { key: 'dia', label: otherDay ? TASK_HORIZON_COPY.dia : TASK_HORIZON_COPY.hoy, content: renderDia() },
          { key: 'luego', label: TASK_HORIZON_COPY.luego, content: renderLuego() },
        ]}
      />
    );
  };

  return (
    <>
      <Box sx={rootSx}>
        {showHabitCarousel ? (
          <Box sx={{ flexShrink: 0, pb: stackTokens.spacing }}>
            {renderHabitCarousel()}
          </Box>
        ) : null}
        {renderContenido()}
      </Box>
      {renderTaskPopup()}
      {renderActionsPopover()}
    </>
  );
};

export default TareasTable;
