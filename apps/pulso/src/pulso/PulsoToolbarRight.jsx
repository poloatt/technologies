import React, { useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { SystemButtons } from '@shared/components/common/SystemButtons';
import { TOOLBAR_ICON_BUTTON_SX } from '@shared/components/common/ToolbarAddButton';
import { isUnifiedApp } from '@shared/config/appMode.js';
import { getIconByKey } from '@shared/navigation/menuIcons';
import useResponsive from '@shared/hooks/useResponsive';
import { matchPulsoSection } from './pulsoToolbarPaths';
import { getPulsoNavTargets } from './pulsoNavConfig';

/** Navegación derecha: Data / Nutrición / Lab. En móvil van en el footer, salvo en la app única. */
export default function PulsoToolbarRight() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { isMobile } = useResponsive();
  const section = matchPulsoSection(pathname);

  const navActions = useMemo(() => {
    if ((isMobile && !isUnifiedApp) || !section) return [];

    return getPulsoNavTargets().map((target) => {
      const isActive = pathname === target.path || pathname.startsWith(`${target.path}/`);
      const Icon = getIconByKey(target.iconKey);
      return {
        key: `nav-${target.id}`,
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
    });
  }, [isMobile, navigate, pathname, section]);

  if (navActions.length === 0) return null;

  return <SystemButtons actions={navActions} gap={{ xs: 0.02, sm: 0.1 }} />;
}
