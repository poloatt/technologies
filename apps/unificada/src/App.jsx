import React, { Suspense, useEffect } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { CssBaseline, ThemeProvider } from '@mui/material';

import { PrivateRoute } from '@shared/navigation';
import { clearLastAppPaths } from '@shared/navigation/lastAppPath.js';
import { Login } from '@shared/pages/Login';
import { Register } from '@shared/pages/Register';
import AuthCallback from '@shared/components/auth/AuthCallback';
import AuthError from '@shared/components/auth/AuthError';
import { AppLoadingScreen, CustomSnackbarProvider, ErrorBoundary } from '@shared/components/common';
import TimezoneInitializer from '@shared/components/TimezoneInitializer';
import theme from '@shared/context/ThemeContext';
import { useAuth } from '@shared/context/AuthContext';
import { NavigationBarProvider } from '@shared/context/NavigationBarContext';
import { SidebarProvider } from '@shared/context/SidebarContext';
import { UISettingsProvider } from '@shared/context/UISettingsContext';
import { ValuesVisibilityProvider } from '@shared/context/ValuesVisibilityContext';
import { lazyWithRetry } from '@shared/utils/lazyWithRetry.jsx';
import { findAppKeyForPath, registerAppPreloads } from '@shared/utils/navigationUtils';

import { HabitsProvider } from '@foco/features/habits/context/HabitsContext.jsx';
import { RutinasProvider } from '@foco/features/rutinas/context/RutinasContext.jsx';
import { focoRoutes, preloadFoco } from '@foco/routes.jsx';
import { useFocoSession } from '@foco/useFocoSession.js';
import { cajaPublicRoutes, cajaRoutes, preloadCaja } from '@caja/routes.jsx';
import { preloadPulso, pulsoRoutes } from '@pulso/routes.jsx';
import UnifiedLayout from './UnifiedLayout.jsx';

const Perfil = lazyWithRetry(() => import('@shared/pages/Perfil'));
const Configuracion = lazyWithRetry(() => import('@shared/pages/Configuracion'));
const Preferencias = lazyWithRetry(() => import('@shared/pages/Preferencias'));

registerAppPreloads({ foco: preloadFoco, caja: preloadCaja, pulso: preloadPulso });

/** Un error en una pantalla no tapa el footer ni las otras apps. Al navegar, se vuelve a intentar. */
function AppBoundary() {
  const { key } = useLocation();
  return (
    <ErrorBoundary resetKey={key}>
      <Outlet />
    </ErrorBoundary>
  );
}

function AppContent() {
  const { user, loading } = useAuth();
  const { pathname } = useLocation();

  // Los datos de Foco se piden solo al estar en Foco
  useFocoSession(findAppKeyForPath(pathname) === 'foco' ? user : null);

  useEffect(() => {
    if (!loading && !user) clearLastAppPaths();
  }, [loading, user]);

  if (loading) return <AppLoadingScreen />;

  return (
    <Suspense fallback={<AppLoadingScreen />}>
      <Routes>
        <Route path="/login" element={user ? <Navigate to="/tareas" replace /> : <Login />} />
        <Route path="/registro" element={<Register />} />
        <Route path="/auth/callback" element={<AuthCallback />} />
        <Route path="/auth/callback/*" element={<AuthCallback />} />
        <Route path="/auth/error" element={<AuthError />} />
        {cajaPublicRoutes}

        <Route path="/" element={<Navigate to="/tareas" replace />} />

        <Route element={<PrivateRoute />}>
          <Route element={<UnifiedLayout />}>
            <Route element={<AppBoundary key="foco" />}>{focoRoutes}</Route>
            <Route element={<AppBoundary key="caja" />}>{cajaRoutes}</Route>
            <Route element={<AppBoundary key="pulso" />}>{pulsoRoutes}</Route>
            <Route element={<AppBoundary key="configuracion" />}>
              <Route path="/configuracion" element={<Configuracion />} />
              <Route path="/configuracion/perfil" element={<Perfil />} />
              <Route path="/configuracion/preferencias" element={<Preferencias />} />
            </Route>
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/tareas" replace />} />
      </Routes>
    </Suspense>
  );
}

export default function App() {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <CustomSnackbarProvider>
        <ValuesVisibilityProvider>
          <NavigationBarProvider>
            <SidebarProvider>
              <UISettingsProvider>
                <RutinasProvider>
                  <HabitsProvider>
                    <TimezoneInitializer />
                    <ErrorBoundary>
                      <AppContent />
                    </ErrorBoundary>
                  </HabitsProvider>
                </RutinasProvider>
              </UISettingsProvider>
            </SidebarProvider>
          </NavigationBarProvider>
        </ValuesVisibilityProvider>
      </CustomSnackbarProvider>
    </ThemeProvider>
  );
}
