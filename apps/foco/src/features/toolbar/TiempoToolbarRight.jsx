import React, { useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { SystemButtons } from '@shared/components/common/SystemButtons';
import { TOOLBAR_ICON_BUTTON_SX } from '@shared/components/common/ToolbarAddButton';
import { getIconByKey } from '@shared/navigation/menuIcons';
import { getTiempoNavTargets, TIEMPO_NAV_ORDER } from '@shared/navigation/tiempoNavConfig';
import useResponsive from '@shared/hooks/useResponsive';
import { matchTiempoSection } from '@shared/navigation/tiempoToolbarPaths';

/** Toolbar derecha: navegación de Foco (desktop). */
export default function TiempoToolbarRight() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { isMobile } = useResponsive();
  const section = matchTiempoSection(pathname);

  const navActions = useMemo(() => {
    if (isMobile || !section) return [];

    const targets = getTiempoNavTargets();
    const activeTargetKey = section;

    const navButton = (key, targetKey) => {
      const target = targets[targetKey];
      if (!target) return null;
      const isActive = activeTargetKey === targetKey;
      const Icon = getIconByKey(target.iconKey);
      return {
        key,
        icon: <Icon />,
        label: target.label,
        tooltip: isActive ? target.label : `Ir a ${target.label}`,
        color: isActive ? 'primary.main' : 'text.secondary',
        hoverColor: 'primary.main',
        buttonSx: {
          ...TOOLBAR_ICON_BUTTON_SX,
          ...(isActive && {
            bgcolor: 'action.selected',
            '&:hover': { bgcolor: 'action.selected' },
          }),
        },
        onClick: () => {
          if (!isActive) navigate(target.path);
        },
      };
    };

    return TIEMPO_NAV_ORDER
      .map((targetKey) => navButton(`nav${targetKey}`, targetKey))
      .filter(Boolean);
  }, [isMobile, navigate, section]);

  if (navActions.length === 0) return null;

  return (
    <SystemButtons
      actions={navActions}
      gap={{ xs: 0.02, sm: 0.1 }}
    />
  );
}
