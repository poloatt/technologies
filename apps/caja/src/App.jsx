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
import LegacySetupRedirect from './toolbar/LegacySetupRedirect.jsx';
import { useTrackCajaHistory } from './toolbar/cajaHistory.js';
import CajaUndoHost from './undo/CajaUndoHost.jsx';

// Páginas Caja (lazy)
const Finanzas = React.lazy(() => import('./pages/Finanzas'));
const Propiedades = React.lazy(() => import('./pages/Propiedades'));
const Transacciones = React.lazy(() => import('./pages/Transacciones'));
const Inquilinos = React.lazy(() => import('./pages/Inquilinos'));
const Contratos = React.lazy(() => import('./pages/Contratos'));
const Inventario = React.lazy(() => import('./pages/Inventario'));
const Recurrente = React.lazy(() => import('./pages/Recurrente'));
const Inversiones = React.lazy(() => import('./pages/Inversiones'));
const Dolares = React.lazy(() => import('./pages/Dolares'));
const Creditos = React.lazy(() => import('./pages/Creditos'));
const Autos = React.lazy(() => import('./pages/Autos'));
const MercadoPagoCallbackPage = React.lazy(() =>
  import('./pages/MercadoPagoCallbackPage.jsx').then((m) => ({ default: m.MercadoPagoCallbackPage }))
);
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
                  <Route path="/mercadopago/callback" element={<MercadoPagoCallbackPage />} />

                  <Route path="/" element={<Navigate to="/finanzas" replace />} />

                  <Route element={<PrivateRoute />}>
                    <Route element={<CajaLayout />}>
                      <Route path="/finanzas" element={<Finanzas />} />
                      <Route path="/finanzas/transacciones" element={<Transacciones />} />
                      {/* Cuentas / Monedas / Contactos son popups (?setup=...); estas rutas solo redirigen. */}
                      <Route path="/finanzas/cuentas" element={<LegacySetupRedirect setup="cuentas" to="/finanzas" />} />
                      <Route path="/finanzas/monedas" element={<LegacySetupRedirect setup="monedas" to="/finanzas" />} />
                      <Route path="/finanzas/inversiones" element={<Inversiones />} />
                      <Route path="/finanzas/dolares" element={<Dolares />} />
                      <Route path="/finanzas/creditos" element={<Creditos />} />
                      <Route path="/finanzas/contactos" element={<LegacySetupRedirect setup="contactos" to="/finanzas" />} />
                      <Route path="/finanzas/deudores" element={<LegacySetupRedirect setup="contactos" to="/finanzas" />} />
                      <Route path="/finanzas/recurrente" element={<Recurrente />} />

                      <Route path="/propiedades" element={<Propiedades />} />
                      <Route path="/propiedades/cuentas" element={<LegacySetupRedirect setup="cuentas" to="/propiedades" />} />
                      <Route path="/propiedades/transacciones" element={<Transacciones />} />
                      <Route path="/propiedades/inquilinos" element={<Inquilinos />} />
                      <Route path="/propiedades/contratos" element={<Contratos />} />
                      <Route
                        path="/propiedades/habitaciones"
                        element={<Navigate to="/propiedades" replace />}
                      />
                      <Route path="/propiedades/inventario" element={<Inventario />} />
                      <Route path="/propiedades/inventario/cuentas" element={<LegacySetupRedirect setup="cuentas" to="/propiedades/inventario" />} />
                      <Route path="/propiedades/inventario/transacciones" element={<Transacciones />} />
                      <Route path="/propiedades/inventario/en-propiedades" element={<Inventario />} />
                      <Route path="/propiedades/inventario/sin-ubicacion" element={<Inventario />} />
                      <Route path="/propiedades/autos" element={<Autos />} />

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
