import React, { useEffect, useLayoutEffect } from 'react';
import { Box } from '@mui/material';
import { useUISettings } from '../context/UISettingsContext';
import { useNavigate, Outlet, useLocation } from 'react-router-dom';
import { useSidebar } from '../context/SidebarContext';
import { useAuth } from '../context/AuthContext';
import { Header, Toolbar, AgendaUnifiedBar } from '../navigation';
import { isUnifiedToolbarPath } from '../navigation/unifiedBarPaths';
import {
  calculateTopPadding,
  getMainBottomPadding,
  shouldRenderAppSidebar,
  AGENDA_UNIFIED_BAR_CONFIG,
  HEADER_CONFIG,
  TOOLBAR_CONFIG,
  FOOTER_CONFIG,
  SPACING,
} from '../config/uiConstants.js';
import { Footer } from '../navigation';
import { Sidebar, BottomNavigation, useBottomNavItems } from '../navigation';
import { MovedToFocoNotice, PwaInstallBanner } from '../components/pwa';
import { FormManagerProvider } from '../context/FormContext';
import { GlobalFormEventListener } from '../context/GlobalFormEventListener';
import useResponsive from '../hooks/useResponsive';
import { useNavigationState } from '../utils/navigationUtils';

/** @param {{ bottomNavExtra?: React.ReactNode }} props - bottomNavExtra: acción a la derecha de la barra inferior */
export function Layout({ bottomNavExtra = null }) {
  const { isMobile, isTablet, isMobileOrTablet } = useResponsive();
  const navigate = useNavigate();
  const location = useLocation();
  const currentPath = location.pathname;
  
  // Usar utilidad centralizada para navegación
  const { moduloActivo, nivel1Activo, nivel2 } = useNavigationState(currentPath);
  
  const { isOpen, isDesktop, sidebarWidth, collapsedWidth } = useSidebar();
  const { showEntityToolbarNavigation, showSidebarCollapsed } = useUISettings();
  const { user } = useAuth();

  useEffect(() => {
    const handleHeaderAddButton = (event) => {
      if (!event.detail?.path) return;
      if (event.detail.path !== location.pathname) {
        navigate(event.detail.path, { state: { openAdd: true } });
      } else {
        window.dispatchEvent(new CustomEvent('openAddFormLocal'));
      }
    };
    window.addEventListener('headerAddButtonClicked', handleHeaderAddButton);
    return () => window.removeEventListener('headerAddButtonClicked', handleHeaderAddButton);
  }, [navigate, location.pathname]);

  const bottomNavHeight = useBottomNavItems().length > 0 ? SPACING.bottomNavigationHeight : 0;
  // Los avisos van fuera del Layout: leen de aquí sobre qué altura apoyarse
  useLayoutEffect(() => {
    document.documentElement.style.setProperty('--bottom-nav-height', `${bottomNavHeight}px`);
  }, [bottomNavHeight]);

  if (!user) {
    navigate('/login');
    return null;
  }

  // Usar constantes centralizadas para dimensiones
  // Mostrar siempre la Toolbar en desktop; respetar preferencia solo en móvil/tablet
  // Nota UX: el setting "showEntityToolbarNavigation" está pensado SOLO para móvil.
  // En tablet/desktop la Toolbar siempre debe mostrarse (evita que quede "oculta" en pantallas medianas).
  const showToolbar = isMobile ? showEntityToolbarNavigation : true;
  const unifiedBar = isUnifiedToolbarPath(currentPath);
  const totalTopPadding = calculateTopPadding(showToolbar, unifiedBar);
  const sidebarTopPadding = calculateTopPadding(showToolbar, unifiedBar);
  const showHeader = !unifiedBar;
  const showLegacyToolbar = showToolbar && !unifiedBar;
  const showAgendaBar = unifiedBar;
  
  // Padding superior para el main
  const mainTopPadding = totalTopPadding;

  // Sidebar en desktop; móvil/tablet usa BottomNavigation
  const shouldRenderSidebar = shouldRenderAppSidebar(isMobileOrTablet, currentPath);

  const getMainContentMargin = () => {
    if (isMobileOrTablet) {
      return 0;
    }
    return isOpen ? sidebarWidth : collapsedWidth;
  };

  const mainContentMargin = getMainContentMargin();
  const mainBottomPadding = getMainBottomPadding(isMobileOrTablet);
  const mainScrollBottom = isMobileOrTablet
    ? `calc(${bottomNavHeight}px + env(safe-area-inset-bottom, 0px))`
    : 0;

  return (
    <FormManagerProvider>
      <GlobalFormEventListener />
      <Box sx={{ minHeight: '100vh', maxWidth: '100vw', bgcolor: 'background.default', position: 'relative' }}>
        {showHeader && (
          <Box sx={{ position: 'fixed', top: 0, left: 0, width: '100vw', zIndex: HEADER_CONFIG.zIndex }}>
            <Header />
          </Box>
        )}
        {showAgendaBar && (
          <Box sx={{ position: 'fixed', top: 0, left: 0, width: '100vw', zIndex: AGENDA_UNIFIED_BAR_CONFIG.zIndex, overflow: 'visible' }}>
            <AgendaUnifiedBar currentPath={currentPath} />
          </Box>
        )}
        {showLegacyToolbar && (
          <Box sx={{ position: 'fixed', top: `${HEADER_CONFIG.height}px`, left: 0, width: '100vw', zIndex: TOOLBAR_CONFIG.zIndex }}>
            <Toolbar 
              moduloActivo={moduloActivo}
              nivel1={nivel2}
              currentPath={currentPath}
            />
          </Box>
        )}
        {/* Sidebar */}
        {isOpen !== undefined && shouldRenderSidebar && (
          <Box
            sx={{
              position: 'fixed',
              top: `${sidebarTopPadding}px`,
              left: 0,
              height: isMobile
                ? `calc(100vh - ${sidebarTopPadding}px - ${bottomNavHeight}px)`
                : `calc(100vh - ${sidebarTopPadding}px - ${FOOTER_CONFIG.height}px)`,
              zIndex: 1100,
              width: isOpen ? sidebarWidth : collapsedWidth,
              transition: 'width 0.3s',
              bgcolor: 'background.default',
              borderRight: '1.5px solid #232323',
              overflow: 'hidden',
              display: 'block',
            }}
          >
            <Sidebar moduloActivo={moduloActivo} nivel1Activo={nivel1Activo} />
          </Box>
        )}
        {/* Main content */}
        <Box
          sx={{
            position: 'fixed',
            top: 0,
            left: mainContentMargin,
            right: 0,
            bottom: mainScrollBottom,
            pt: `${mainTopPadding}px`,
            pb: isMobileOrTablet ? 2 : mainBottomPadding,
            bgcolor: 'background.default',
            overflowY: 'auto',
            overflowX: 'hidden',
            zIndex: 1,
            scrollbarGutter: 'stable',
            transition: 'left 0.3s',
            '&::-webkit-scrollbar': {
              width: '8px',
            },
            '&::-webkit-scrollbar-track': {
              background: 'transparent',
            },
            '&::-webkit-scrollbar-thumb': {
              background: 'rgba(255, 255, 255, 0.1)',
              borderRadius: '4px',
            },
            '&::-webkit-scrollbar-thumb:hover': {
              background: 'rgba(255, 255, 255, 0.2)',
            }
          }}
        >
          <Box sx={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            gap: 0,
            minHeight: 0,
            border: 'none',
            outline: 'none',
            pb: { xs: 1, sm: 0 },
          }}>
            <Outlet />
          </Box>
        </Box>
        {isMobileOrTablet && <BottomNavigation>{bottomNavExtra}</BottomNavigation>}
        {/* Footer health-check: solo desktop; en móvil compite con BottomNavigation */}
        {!isMobileOrTablet && (
          <Box sx={{ position: 'fixed', left: 0, bottom: 0, width: '100vw', zIndex: 1300, height: `${FOOTER_CONFIG.height}px` }}>
            <Footer isDesktop={isDesktop} isSidebarOpen={isOpen && isDesktop} />
          </Box>
        )}
        <PwaInstallBanner />
        <MovedToFocoNotice />
      </Box>
    </FormManagerProvider>
  );
}

export default Layout;
