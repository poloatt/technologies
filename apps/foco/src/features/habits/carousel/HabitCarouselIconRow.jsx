import React, { useCallback, memo, useMemo } from 'react';
import { Box, CircularProgress } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { AnimatePresence, motion } from 'framer-motion';
import { resolveCarouselItemConfig } from '@shared/habits';
import { getHabitSlotCopy } from '@shared/copy/agendaTerminology';
import HabitCarouselEmptyState from './HabitCarouselEmptyState';
import HabitCarouselIconButton from '@shared/components/habits/HabitCarouselIconButton';
import HabitCarouselScrollTrack from '@shared/components/habits/HabitCarouselScrollTrack';
import { getHabitCarouselSurface } from '@shared/styles/habitCarouselStyles';
import { dispatchOpenHabitsManager } from '../manager';

const MotionBox = motion.create(Box);

function renderCarouselIcon({
  entry,
  index,
  sectionIconsMap,
  rutinaHoy,
  habitsPreferences,
  currentTimeOfDay,
  mode,
  dense,
  interactive,
  showCompletionState,
  size,
  iconFontSize,
  onToggle,
  allowPostpone = false,
  onDefer = null,
}) {
  const { section, itemId, horario } = entry;
  const Icon = sectionIconsMap.iconsMap[section]?.[itemId];
  const label = sectionIconsMap.labelsMap[section]?.[itemId] || itemId;
  if (!Icon) return null;

  const itemConfig = resolveCarouselItemConfig(
    section,
    itemId,
    rutinaHoy,
    habitsPreferences,
  );
  const itemValue = rutinaHoy?.[section]?.[itemId];
  const uniqueKey = `${section}.${itemId}.${horario || 'none'}.${index}`;
  const deferEnabled = allowPostpone && mode === 'ahora';

  return (
    <MotionBox
      key={uniqueKey}
      layout
      initial={{ opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.6 }}
      transition={{ duration: 0.2 }}
      sx={{ display: 'inline-flex', flex: '0 0 auto' }}
    >
      <HabitCarouselIconButton
        section={section}
        itemId={itemId}
        Icon={Icon}
        label={label}
        itemConfig={itemConfig}
        itemValue={itemValue}
        currentTimeOfDay={currentTimeOfDay}
        rutinaHoy={rutinaHoy}
        mode={mode}
        displayHorario={horario || null}
        dense={dense}
        interactive={interactive}
        showCompletionState={showCompletionState}
        size={size}
        iconFontSize={iconFontSize}
        onToggle={onToggle}
        allowPostpone={deferEnabled}
        onDefer={onDefer}
        carouselSlot={mode === 'ahora' ? 'ahora' : 'luego'}
      />
    </MotionBox>
  );
}

/**
 * Shell compartido del carrusel: drag scroll, íconos, bordes finitos.
 * @param {'ahora'|'luego'} mode
 */
function HabitCarouselIconRow({
  mode = 'ahora',
  variant = 'iconsRow',
  dense = true,
  showDividers = true,
  enableDragScroll = true,
  interactive = true,
  carouselItems,
  pendingItems,
  rutinaHoy,
  sectionIconsMap,
  habitsPreferences = {},
  currentTimeOfDay,
  rutinasLoading,
  habitsLoading,
  rutinasError,
  hasConfiguredHabits = true,
  scrollRef,
  carouselRef,
  isDragging,
  bind,
  onToggle,
  onConfigure,
  allowPostpone = false,
  onDefer = null,
  mobile = false,
}) {
  const theme = useTheme();

  const { size, dividerColor, iconFontSize } = getHabitCarouselSurface(theme, {
    mobile,
  });
  const panelBg = theme.palette.background.default;
  const fadeColor = panelBg;

  const handleConfigure = useCallback(() => {
    if (onConfigure) {
      onConfigure();
      return;
    }
    dispatchOpenHabitsManager();
  }, [onConfigure]);

  const hasPending = pendingItems.length > 0;

  const showCompletionState = mode === 'ahora';
  const slotCopy = getHabitSlotCopy(mode);

  const scrollTrackSx = useMemo(() => ({
    display: 'flex',
    flexWrap: 'nowrap',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: mobile ? 0.5 : (dense ? 0.25 : 0.5),
    overflowX: 'auto',
    overflowY: 'hidden',
    touchAction: 'pan-x pan-y',
    overscrollBehaviorX: 'contain',
    WebkitOverflowScrolling: 'touch',
    cursor: enableDragScroll ? (isDragging ? 'grabbing' : 'grab') : 'auto',
    userSelect: enableDragScroll ? 'none' : 'auto',
    scrollbarWidth: 'none',
    msOverflowStyle: 'none',
    minHeight: size + 4,
    '&::-webkit-scrollbar': { display: 'none' },
  }), [dense, enableDragScroll, isDragging, mobile, size]);

  if (variant !== 'iconsRow') return null;

  if (!hasPending) {
    if (rutinasLoading || habitsLoading) {
      return (
        <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: 36 }}>
          <CircularProgress size={18} aria-label="Cargando hábitos" />
        </Box>
      );
    }

    if (rutinasError) {
      return <HabitCarouselEmptyState variant="error" mode={mode} />;
    }

    if (!hasConfiguredHabits) {
      return (
        <HabitCarouselEmptyState
          variant="noHabits"
          mode={mode}
          onConfigure={handleConfigure}
        />
      );
    }

    return <HabitCarouselEmptyState variant="allDone" mode={mode} />;
  }

  const iconDense = dense && !mobile;

  return (
    <Box
      role="region"
      aria-label={slotCopy.regionAriaLabel}
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: 0.25,
        width: '100%',
        pt: dense ? 0.25 : 0.5,
        pb: dense ? 0.25 : 0,
        ...(showDividers && {
          borderTop: '1px solid',
          borderColor: dividerColor,
        }),
      }}
    >
      <Box sx={{ position: 'relative', width: '100%', minWidth: 0 }}>
        <HabitCarouselScrollTrack
          itemCount={pendingItems.length}
          fadeColor={fadeColor}
          theme={theme}
          scrollTrackSx={scrollTrackSx}
          enableDragScroll={enableDragScroll}
          centerWhenFits
          showEdgeCaps={false}
          bind={bind}
          mergeScrollRef={(node) => {
            scrollRef.current = node;
            carouselRef.current = node;
          }}
        >
          <AnimatePresence mode="popLayout" initial={false}>
            {pendingItems.map((entry, index) => renderCarouselIcon({
              entry,
              index,
              sectionIconsMap,
              rutinaHoy,
              habitsPreferences,
              currentTimeOfDay,
              mode,
              dense: iconDense,
              interactive,
              showCompletionState,
              size,
              iconFontSize,
              onToggle,
              allowPostpone,
              onDefer,
            }))}
          </AnimatePresence>
        </HabitCarouselScrollTrack>
      </Box>
    </Box>
  );
}

export default memo(HabitCarouselIconRow);
