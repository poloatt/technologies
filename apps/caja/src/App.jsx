import React, { Suspense, useCallback, useState } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { ThemeProvider, CssBaseline } from '@mui/material';

// Importaciones compartidas
import { PrivateRoute } from '@shared/navigation';
import { Layout } from '@shared/layouts/Layout';
import { Login } from '@shared/pages/Login';
import { Register } from '@shared/pages/Register';
import AuthCallback from '@shared/components/auth/AuthCallback';
import AuthError from '@shared/components/auth/AuthError';
import { AppLoadingScreen, CustomSnackbarProvider, ErrorBoundary } from '@shared/components/common';
import theme from '@shared/context/ThemeContext';
import { ValuesVisibilityProvider } from '@shared/context/ValuesVisibilityContext';
import { NavigationBarProvider } from '@shared/context/NavigationBarContext';
import { SidebarProvider } from '@shared/context/SidebarContext';
import { UISettingsProvider } from '@shared/context/UISettingsContext';
import { useAuth } from '@shared/context/AuthContext';

import CajaSetupHost from './toolbar/CajaSetupHost.jsx';
import { cajaPublicRoutes, cajaRoutes } from './routes.jsx';
import { useTrackCajaHistory } from './toolbar/cajaHistory.js';
import CajaUndoHost from './undo/CajaUndoHost.jsx';

// Páginas compartidas (lazy)
const Perfil = React.lazy(() => import('@shared/pages/Perfil'));
const Configuracion = React.lazy(() => import('@shared/pages/Configuracion'));
const Preferencias = React.lazy(() => import('@shared/pages/Preferencias'));

/** Layout compartido + host único de los popups setup (Cuentas / Monedas / Contactos). */
function CajaLayout() {
  useTrackCajaHistory();
  // Al deshacer, la pantalla se vuelve a montar para leer los datos restaurados
  const [undoVersion, setUndoVersion] = useState(0);
  const handleReverted = useCallback(() => setUndoVersion((version) => version + 1), []);
  return (
    <>
      <CajaUndoHost onReverted={handleReverted} />
      <Layout key={`layout-${undoVersion}`} />
      <CajaSetupHost key={`setup-${undoVersion}`} />
    </>
  );
}

function App() {
  const { user, loading } = useAuth();

  if (process.env.NODE_ENV === 'development' && !user && !loading) {
    console.log('🏠 ATTA AUTH STATE:', { authenticated: !!user, loading });
  }

  if (loading) {
    return <AppLoadingScreen />;
  }

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <CustomSnackbarProvider>
        <ValuesVisibilityProvider>
          <NavigationBarProvider>
            <SidebarProvider>
              <UISettingsProvider>
                <ErrorBoundary>
                <Suspense fallback={<AppLoadingScreen />}>
                <Routes>
                  {/* Rutas públicas */}
                  <Route path="/login" element={user ? <Navigate to="/finanzas" replace /> : <Login />} />
                  <Route path="/registro" element={<Register />} />
                  <Route path="/auth/callback" element={<AuthCallback />} />
                  <Route path="/auth/callback/*" element={<AuthCallback />} />
                  <Route path="/auth/error" element={<AuthError />} />
                  {cajaPublicRoutes}

                  <Route path="/" element={<Navigate to="/finanzas" replace />} />

                  <Route element={<PrivateRoute />}>
                    <Route element={<CajaLayout />}>
                      {cajaRoutes}

                      <Route path="/configuracion" element={<Configuracion />} />
                      <Route path="/configuracion/perfil" element={<Perfil />} />
                      <Route path="/configuracion/preferencias" element={<Preferencias />} />
                    </Route>
                  </Route>

                  <Route path="*" element={<Navigate to="/finanzas" replace />} />
                </Routes>
                </Suspense>
                </ErrorBoundary>
              </UISettingsProvider>
            </SidebarProvider>
          </NavigationBarProvider>
        </ValuesVisibilityProvider>
      </CustomSnackbarProvider>
    </ThemeProvider>
  );
}

export default App;
