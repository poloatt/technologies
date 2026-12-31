import React from 'react';
import { Box, IconButton, Tooltip } from '@mui/material';
import { HabitCounterBadge } from './HabitCounterBadge.jsx';
import {
  getHorarioForCarousel,
  isHabitFullyCompletedToday,
  isHabitHorarioCompleted,
  resolveHabitIconPresentation,
  resolveDoneFranjaBadges,
  resolveHabitDeferralMenuOptions,
  canDeferHabit,
  HABIT_DEFERRAL_ACTION,
  isHabitHiddenByDeferral,
} from '@shared/habits/index.js';
import { getCurrentTimeOfDay } from '@shared/utils/timeOfDayUtils.js';
import { getRutinaDayMode, isRutinaFuturePreview } from '@shared/utils/rutinaDayMode.js';
import { getPeriodicCarouselCopy, RUTINA_DAY_GROUP_COPY } from '@shared/copy/agendaTerminology.js';
import { resolveHabitDisplayIcon } from '@shared/utils/habitOutlineIcons.js';
import { getHabitCarouselIconButtonSx, getHabitIconTokens } from '../styles/habitIconStyles.js';
import useHabitItemContextMenu from '../hooks/useHabitItemContextMenu.js';
import HabitItemPostponeMenu from './HabitItemPostponeMenu.jsx';

const postponeIconWrapSx = {
  cursor: 'context-menu',
  WebkitTouchCallout: 'none',
  userSelect: 'none',
  touchAction: 'manipulation',
};

/** Ahora + franjas atrasadas del mismo día (sinHacer en carrusel). */
const DEFERRAL_CAROUSEL_SLOTS = new Set(['ahora', 'sinHacer']);

/**
 * Botón de hábito en carrusel. Presentación canónica de Hábitos
 * (outline pendiente; hechos filled planos con tono hoy / antes).
 */
export default function HabitCarouselIconButton({
  section,
  itemId,
  Icon,
  iconName = null,
  label,
  itemConfig,
  itemValue,
  currentTimeOfDay,
  rutinaHoy,
  mode = 'ahora',
  displayHorario: displayHorarioProp = null,
  /** Varias franjas en un solo icono con sus insignias; un toque avanza a la siguiente. */
  franjas = null,
  isCadenciaDebt = false,
  dense,
  interactive,
  showCompletionState,
  isScheduled = true,
  carouselSlot,
  size,
  iconFontSize,
  onToggle,
  requireExpand = false,
  onRequireExpand,
  allowPostpone = false,
  onDefer = null,
  onPostpone = null,
  /** 'today' | 'before' — hechos filled planos (hoy vs cuota anterior). */
  doneTone = null,
  /** false solo en carrusel de Tareas (filled pendiente legacy). Default: outline. */
  preferOutlineWhenPending = true,
  /** Hecho hoy/histórico: un icono con insignias de franja en multi-horario. */
  consolidateDoneFranjas = false,
  quotaSlot = null,
  /** Acciones del menú en un día que no es hoy. */
  dayActions = null,
}) {
  const horariosConfig = Array.isArray(itemConfig?.horarios) ? itemConfig.horarios : [];
  const completadoHoy = itemValue !== undefined ? itemValue : false;

  const groupsFranjas = franjas?.length > 1;
  const isFranjaDone = (franja) => isHabitHorarioCompleted(completadoHoy, franja);
  const displayHorario = groupsFranjas
    ? (franjas.find((franja) => !isFranjaDone(franja)) || franjas[0])
    : displayHorarioProp;

  const horarioToShow = displayHorario || getHorarioForCarousel(
    mode,
    horariosConfig,
    currentTimeOfDay,
    completadoHoy,
  );

  const isObjectFormat = typeof itemValue === 'object' && itemValue !== null && !Array.isArray(itemValue);
  const isBooleanFormat = typeof itemValue === 'boolean';
  const frecuencia = Number(itemConfig?.frecuencia || 1);
  const hasMultipleDaily = frecuencia > 1 || horariosConfig.length > 1;

  const isHistoricalDay = rutinaHoy?.fecha && getRutinaDayMode(rutinaHoy.fecha) === 'historical';
  // Badges en Hecho (prop) o histórico; el visual “parcial = hecho” solo con prop del sector Hecho.
  const shouldShowDoneFranjaBadges = consolidateDoneFranjas || isHistoricalDay;

  let isCompleted = false;
  if (showCompletionState) {
    if (groupsFranjas) {
      isCompleted = franjas.every(isFranjaDone);
    } else if (consolidateDoneFranjas && hasMultipleDaily && isObjectFormat && !displayHorario) {
      // Hecho cerrado (sin franjaKey): icono limpio, desmarca última franja al toggle.
      isCompleted = isHabitFullyCompletedToday(itemValue, horariosConfig);
    } else if (hasMultipleDaily && isObjectFormat && horarioToShow) {
      isCompleted = itemValue[horarioToShow] === true;
    } else if (hasMultipleDaily && isObjectFormat) {
      isCompleted = isHabitFullyCompletedToday(itemValue, horariosConfig);
    } else if (isObjectFormat) {
      isCompleted = isHabitFullyCompletedToday(itemValue, horariosConfig);
    } else if (isBooleanFormat) {
      isCompleted = itemValue === true;
    }
  }

  const completedFranjaBadges = (
    showCompletionState
    && shouldShowDoneFranjaBadges
    && isCompleted
    && consolidateDoneFranjas
    && !displayHorario
  )
    ? resolveDoneFranjaBadges({
      config: itemConfig,
      itemValue: completadoHoy,
      franjaKey: null,
    })
    : null;
  const fullyCompleted = !showCompletionState
    || !hasMultipleDaily
    || !isObjectFormat
    || isHabitFullyCompletedToday(itemValue, horariosConfig);

  const presentation = resolveHabitIconPresentation({
    isCompleted,
    carouselSlot: showCompletionState ? carouselSlot : null,
    isScheduled: showCompletionState ? isScheduled : true,
    preferOutlineWhenPending,
    doneTone: fullyCompleted ? doneTone : null,
    forcePlainPending: isRutinaFuturePreview(rutinaHoy),
  });

  const isDoneVisual = presentation.doneTone != null;
  const statusLabel = groupsFranjas
    ? franjas.map((franja) => `${franja.toLowerCase()} ${isFranjaDone(franja) ? 'hecha' : 'pendiente'}`).join(', ')
    : (isDoneVisual ? 'completado' : 'pendiente');
  const isNotTodaySlot = showCompletionState
    && !isHistoricalDay
    && (carouselSlot === 'notToday' || (!carouselSlot && !isScheduled));
  const isPlainPending = presentation.variant === 'plainPending'
    || presentation.variant === 'deferredPending';
  const periodicHint = isCadenciaDebt ? getPeriodicCarouselCopy(mode, { isCadenciaDebt: true }) : '';
  const expandHint = requireExpand ? 'Expandir grupo para elegir franja' : '';
  const plainHint = isNotTodaySlot ? RUTINA_DAY_GROUP_COPY.notToday : '';
  const tooltipTitle = expandHint
    ? `${label} — ${expandHint}`
    : (plainHint
      ? `${label} — ${plainHint}`
      : (periodicHint ? `${label} — ${periodicHint}` : label));
  const canQuickToggle = interactive && !requireExpand && !isNotTodaySlot;
  const canInteract = interactive && !isNotTodaySlot && !requireExpand;
  // Hecho cerrado sin franjaKey: no forzar horario de carrusel (desmarca la última).
  const toggleHorario = groupsFranjas ? franjas : (consolidateDoneFranjas && !displayHorario && fullyCompleted)
    ? null
    : (displayHorario || horarioToShow);

  const postponeFranja = displayHorario || horarioToShow || getCurrentTimeOfDay();
  const isHiddenByDeferral = isHabitHiddenByDeferral({
    rutina: rutinaHoy,
    section,
    itemId,
    franja: postponeFranja,
  });

  const deferMenuSlotAllowed = DEFERRAL_CAROUSEL_SLOTS.has(carouselSlot);
  const canOpenDeferMenu = allowPostpone && interactive && deferMenuSlotAllowed && canDeferHabit({
    rutina: rutinaHoy,
    section,
    itemId,
    config: itemConfig,
    itemValue: completadoHoy,
    focusHorario: postponeFranja,
    readOnly: !interactive,
    allowPostpone: allowPostpone && deferMenuSlotAllowed,
  });
  // Mini-card informativa en cualquier botón interactivo del carrusel.
  const canOpenPreviewMenu = interactive && Boolean(label || itemId);
  const { menuState, closeMenu, getPostponeHandlers } = useHabitItemContextMenu({
    enabled: canOpenDeferMenu || canOpenPreviewMenu,
  });

  // Aplazado y hecho igual (p. ej. desde otro día): se muestra como hecho
  if (isHiddenByDeferral && !isDoneVisual) {
    return null;
  }
  const postponeEntry = { section, itemId, config: itemConfig, itemValue: completadoHoy, label };
  const resolveMenuMeta = () => {
    const deferOptions = resolveHabitDeferralMenuOptions({
      rutina: rutinaHoy,
      section,
      itemId,
      config: itemConfig,
      itemValue: completadoHoy,
      focusHorario: postponeFranja,
      readOnly: !interactive,
      allowPostpone: allowPostpone && deferMenuSlotAllowed,
    });
    return {
      ...deferOptions,
      canDefer: Boolean(canOpenDeferMenu && deferOptions?.canDefer),
      canPreview: canOpenPreviewMenu,
    };
  };
  const postponeHandlers = (canOpenDeferMenu || canOpenPreviewMenu)
    ? getPostponeHandlers(postponeEntry, resolveMenuMeta)
    : {};
  const postponeEnabled = canOpenDeferMenu || canOpenPreviewMenu;

  const mergePostponeIconHandlers = (baseHandlers = {}) => ({
    ...baseHandlers,
    onClick: (event) => {
      postponeHandlers?.onClick?.(event);
      if (event.defaultPrevented) return;
      baseHandlers.onClick?.(event);
    },
    onPointerDown: (event) => {
      postponeHandlers?.onPointerDown?.(event);
      baseHandlers.onPointerDown?.(event);
    },
    onPointerUp: (event) => {
      postponeHandlers?.onPointerUp?.(event);
      baseHandlers.onPointerUp?.(event);
    },
    onPointerMove: (event) => {
      postponeHandlers?.onPointerMove?.(event);
      baseHandlers.onPointerMove?.(event);
    },
    onPointerCancel: (event) => {
      postponeHandlers?.onPointerCancel?.(event);
      baseHandlers.onPointerCancel?.(event);
    },
    onPointerLeave: (event) => {
      postponeHandlers?.onPointerLeave?.(event);
      baseHandlers.onPointerLeave?.(event);
    },
    onContextMenu: (event) => {
      if (postponeHandlers?.onContextMenu) {
        postponeHandlers.onContextMenu(event);
        return;
      }
      baseHandlers.onContextMenu?.(event);
    },
  });

  const DisplayIcon = resolveHabitDisplayIcon(Icon, {
    iconName,
    outline: presentation.outline,
  });
  const { glyph } = getHabitIconTokens({
    mobile: size >= 44,
    compact: size <= 32,
  });
  const resolvedGlyph = iconFontSize || glyph;
  const buttonSx = getHabitCarouselIconButtonSx({
    isCompleted: isDoneVisual,
    size,
    glyph: resolvedGlyph,
    hideBorder: presentation.hideBorder,
    requireExpand,
    interactive: canInteract || isDoneVisual,
    doneTone: presentation.doneTone,
    variant: presentation.variant,
    outline: presentation.outline,
  });

  const plainIcon = (
    <Box
      component="span"
      role="img"
      aria-label={`${label}, ${statusLabel}`}
      sx={getHabitCarouselIconButtonSx({
        isCompleted: false,
        size,
        glyph: resolvedGlyph,
        hideBorder: true,
        interactive: false,
        variant: presentation.variant === 'deferredPending' ? 'deferredPending' : 'plainPending',
        outline: presentation.outline,
      })}
      {...(postponeEnabled ? mergePostponeIconHandlers() : null)}
    >
      {DisplayIcon && <DisplayIcon />}
    </Box>
  );

  const interactiveButton = (
    <IconButton
      size="small"
      disabled={isDoneVisual ? !interactive : (!canInteract && !isDoneVisual)}
      aria-label={requireExpand && !isDoneVisual
        ? `Expandir grupo para marcar ${label}`
        : `${label}, ${statusLabel}`}
      aria-pressed={requireExpand && !isDoneVisual ? undefined : isDoneVisual}
      {...mergePostponeIconHandlers({
        onClick: (e) => {
          e.stopPropagation();
          if (requireExpand && !isDoneVisual) {
            onRequireExpand?.(section, itemId);
            return;
          }
          if (isDoneVisual) {
            if (!interactive) return;
            onToggle(section, itemId, toggleHorario);
            return;
          }
          if (!canQuickToggle) return;
          onToggle(section, itemId, toggleHorario);
        },
        onPointerDown: (e) => e.stopPropagation(),
      })}
      sx={buttonSx}
    >
      {DisplayIcon && <DisplayIcon />}
    </IconButton>
  );

  const habitBadge = (child) => (
    <HabitCounterBadge
      config={itemConfig}
      currentTimeOfDay={currentTimeOfDay}
      displayHorario={completedFranjaBadges ? null : (displayHorario || horarioToShow)}
      completedHorarios={completedFranjaBadges}
      franjas={franjas}
      size={dense && !iconFontSize ? 'small' : 'medium'}
      overlap="subtle"
      rutina={rutinaHoy}
      section={section}
      itemId={itemId}
      isCompleted={isDoneVisual}
      quotaSlot={quotaSlot}
      iconPresentation={presentation}
    >
      {child}
    </HabitCounterBadge>
  );

  let renderedButton = interactiveButton;
  if (isPlainPending && !canQuickToggle) {
    renderedButton = plainIcon;
  }

  const wrapBadge = !isPlainPending || Boolean(horarioToShow) || isDoneVisual;

  return (
    <>
      <Tooltip title={tooltipTitle} arrow placement="top">
        <Box
          component="span"
          sx={{
            display: 'inline-flex',
            flex: '0 0 auto',
            alignItems: 'flex-start',
            justifyContent: 'center',
            verticalAlign: 'middle',
            ...(postponeEnabled ? postponeIconWrapSx : null),
          }}
        >
          {wrapBadge
            ? habitBadge(renderedButton)
            : renderedButton}
        </Box>
      </Tooltip>
      {postponeEnabled && (
        <HabitItemPostponeMenu
          open={menuState.open && menuState.entry?.itemId === itemId && menuState.entry?.section === section}
          anchorPosition={menuState.anchorPosition}
          postponeLabel={menuState.postponeLabel}
          empujarLabel={menuState.empujarLabel}
          showActions={Boolean(menuState.canDefer)}
          onClose={closeMenu}
          habitLabel={label}
          Icon={Icon}
          iconName={iconName}
          config={itemConfig}
          rutina={rutinaHoy}
          section={section}
          itemId={itemId}
          itemValue={completadoHoy}
          onToggleFranja={groupsFranjas ? (franja) => onToggle(section, itemId, franja) : null}
          dayActions={dayActions}
          onPostpone={() => {
            if (!menuState.canPostpone) return;
            const defer = onDefer || onPostpone;
            defer?.(section, itemId, HABIT_DEFERRAL_ACTION.POSTPONE, {
              franja: menuState.franja || postponeFranja,
              postponeTargetDate: menuState.menuOptions?.postponeTargetDate,
              pushTargetDate: menuState.menuOptions?.pushTargetDate,
            });
          }}
          onEmpujar={() => {
            if (!menuState.canEmpujar) return;
            const defer = onDefer || onPostpone;
            defer?.(section, itemId, HABIT_DEFERRAL_ACTION.PUSH, {
              franja: menuState.franja || postponeFranja,
              postponeTargetDate: menuState.menuOptions?.postponeTargetDate,
              pushTargetDate: menuState.menuOptions?.pushTargetDate,
            });
          }}
          onIgnoreToday={() => {
            if (!menuState.canDefer) return;
            const defer = onDefer || onPostpone;
            defer?.(section, itemId, HABIT_DEFERRAL_ACTION.IGNORE, {
              franja: menuState.franja || postponeFranja,
            });
          }}
        />
      )}
    </>
  );
}
