import React, { useMemo } from 'react';
import { Box, Paper, Typography } from '@mui/material';
import { SPACING } from '../config/uiConstants';
import { NAV_TYPO } from '../tipografia';
import { useLocation, useNavigate } from 'react-router-dom';
import { resolveBottomNavItems } from './appNavResolver';
import { DynamicIcon } from '../components/common/DynamicIcon';
import useResponsive from '../hooks/useResponsive';
import { getCurrentAppKey, isRouteActive, navigateToApp, navigateToAppPath, prefetchAppForPath } from '../utils/navigationUtils';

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

/**
 * Navegación inferior móvil.
 * Foco/Pulso: pages. Caja: sin barra, navega por su hub. Apps → AppsButton.
 * App única: Caja, Foco y Pulso.
 */
export default function BottomNavigation() {
  const { theme } = useResponsive();
  const navigate = useNavigate();
  const location = useLocation();
  const currentPath = location.pathname;

  const navItems = useBottomNavItems();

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
              ? item.appKey === getCurrentAppKey()
              : isRouteActive(currentPath, item.activePaths || item.path);

            return (
              <React.Fragment key={`${item.id}-${item.path}`}>
                <Box
                  component="button"
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => (item.navLevel === 'app'
                    ? navigateToApp(navigate, item.appKey, item.path)
                    : navigateToAppPath(navigate, item.path))}
                  onMouseEnter={() => prefetchAppForPath(item.path)}
                  onFocus={() => prefetchAppForPath(item.path)}
                  sx={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    textDecoration: 'none',
                    py: 1,
                    px: 1.5,
                    borderRadius: 1,
                    border: 'none',
                    bgcolor: 'transparent',
                    cursor: 'pointer',
                    opacity: item.isUnderConstruction ? 0.5 : 1,
                    pointerEvents: item.isUnderConstruction ? 'none' : 'auto',
                    '&:hover': {
                      bgcolor: 'action.hover',
                    },
                  }}
                >
                  <Box
                    sx={{
                      color: isActive ? 'primary.main' : 'text.secondary',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      borderRadius: '50%',
                      bgcolor: isActive ? 'action.selected' : 'transparent',
                      p: 1,
                    }}
                  >
                    <DynamicIcon iconKey={item.iconKey} size="small" />
                  </Box>
                  <Typography
                    variant="caption"
                    sx={{
                      color: isActive ? 'primary.main' : 'text.secondary',
                      ...NAV_TYPO.bottomNavLabelSx,
                      fontWeight: isActive ? 500 : 400,
                      mt: 0.2,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {item.label}
                  </Typography>
                </Box>
              </React.Fragment>
            );
          })}
          </Box>
        </Box>
      </Box>
    </Paper>
  );
}
