import React, { forwardRef, useMemo } from 'react';
import { Box, LinearProgress, Paper, Typography } from '@mui/material';
import { SPACING } from '../config/uiConstants';
import { NAV_TYPO } from '../tipografia';
import { useLocation, useNavigate } from 'react-router-dom';
import { resolveBottomNavItems } from './appNavResolver';
import { useAppSwitch } from './useAppSwitch';
import { DynamicIcon } from '../components/common/DynamicIcon';
import useResponsive from '../hooks/useResponsive';
import { getCurrentAppKey, isRouteActive, navigateToAppPath, prefetchAppForPath } from '../utils/navigationUtils';

/**
 * Destinos de la barra inferior. Vacío, sin barra, si el único que hay es la página que se ve
 * (Foco: Tareas). Desde otra página sigue estando: es la forma de volver.
 */
export function useBottomNavItems() {
  const { pathname } = useLocation();
  const appKey = getCurrentAppKey();
  return useMemo(() => {
    const items = resolveBottomNavItems(appKey, pathname);
    return items.length === 1 && items[0].path === pathname ? [] : items;
  }, [appKey, pathname]);
}

/** Botón de la barra inferior: ícono y nombre. */
export const BottomNavButton = forwardRef(function BottomNavButton(
  { iconKey, label, active = false, disabled = false, ...buttonProps },
  ref,
) {
  const color = active ? 'primary.main' : 'text.secondary';
  return (
    <Box
      ref={ref}
      component="button"
      type="button"
      {...buttonProps}
      sx={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        py: 1,
        px: 1.5,
        borderRadius: 1,
        border: 'none',
        bgcolor: 'transparent',
        cursor: 'pointer',
        opacity: disabled ? 0.5 : 1,
        pointerEvents: disabled ? 'none' : 'auto',
        '&:hover': { bgcolor: 'action.hover' },
      }}
    >
      <Box
        sx={{
          color,
          display: 'flex',
          borderRadius: '50%',
          bgcolor: active ? 'action.selected' : 'transparent',
          p: 1,
        }}
      >
        <DynamicIcon iconKey={iconKey} size="small" />
      </Box>
      <Typography
        variant="caption"
        sx={{
          color,
          ...NAV_TYPO.bottomNavLabelSx,
          fontWeight: active ? 500 : 400,
          mt: 0.2,
          whiteSpace: 'nowrap',
        }}
      >
        {label}
      </Typography>
    </Box>
  );
});

/**
 * Navegación inferior móvil.
 * Foco/Pulso: pages. Caja: sin barra, navega por su hub. Apps → AppsButton.
 * App única: Caja, Foco y Pulso, centrados. A la derecha, aparte, lo que no navega: Robin (children).
 */
export default function BottomNavigation({ children }) {
  const { theme } = useResponsive();
  const navigate = useNavigate();
  const location = useLocation();
  const currentPath = location.pathname;

  const navItems = useBottomNavItems();
  const { pendingAppKey, activeAppKey, switchApp } = useAppSwitch();

  if (navItems.length === 0) return null;

  return (
    <Paper
      elevation={0}
      sx={{
        position: 'fixed',
        bottom: 0,
        left: 0,
        width: '100vw',
        zIndex: 1200,
        borderRadius: 0,
        bgcolor: theme.palette.background.default,
        boxShadow: 'none',
        borderTop: '1px solid',
        borderColor: theme.palette.divider,
        m: 0,
        p: 0,
        pb: 'env(safe-area-inset-bottom, 0px)',
        minHeight: `calc(${SPACING.bottomNavigationHeight}px + env(safe-area-inset-bottom, 0px))`,
      }}
    >
      {pendingAppKey && (
        // Aparece recién si la espera se nota
        <LinearProgress
          aria-label="Cargando"
          sx={{
            position: 'absolute',
            top: -2,
            left: 0,
            right: 0,
            height: 2,
            bgcolor: 'transparent',
            opacity: 0,
            animation: 'app-switch-wait 0s linear 250ms forwards',
            '@keyframes app-switch-wait': { to: { opacity: 1 } },
          }}
        />
      )}
      <Box
        sx={{
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'flex-start',
          height: '88px',
          width: '100%',
          pt: 0,
        }}
      >
        <Box
          sx={{
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            width: '100%',
            height: '56px',
            px: { xs: 1, sm: 2 },
            overflowX: 'auto',
            overflowY: 'hidden',
            scrollbarWidth: 'none',
            '&::-webkit-scrollbar': { display: 'none' },
          }}
        >
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 1.5,
              mx: 'auto',
            }}
          >
          {navItems.map((item) => {
            const isActive = item.navLevel === 'app'
              ? item.appKey === activeAppKey
              : isRouteActive(currentPath, item.activePaths || item.path);

            return (
              <BottomNavButton
                key={`${item.id}-${item.path}`}
                iconKey={item.iconKey}
                label={item.label}
                active={isActive}
                disabled={item.isUnderConstruction}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => (item.navLevel === 'app'
                  ? switchApp(item.appKey, item.path)
                  : navigateToAppPath(navigate, item.path))}
                onPointerDown={() => prefetchAppForPath(item.path)}
                onMouseEnter={() => prefetchAppForPath(item.path)}
                onFocus={() => prefetchAppForPath(item.path)}
              />
            );
          })}
          </Box>
        </Box>
        {children && (
          <Box sx={{ position: 'absolute', top: 0, right: { xs: 4, sm: 16 }, height: 56, display: 'flex', alignItems: 'center' }}>
            {children}
          </Box>
        )}
      </Box>
    </Paper>
  );
}
