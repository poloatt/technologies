import React from 'react';
import { Navigate, Route } from 'react-router-dom';
import { lazyWithRetry } from '@shared/utils/lazyWithRetry.jsx';
import LegacySetupRedirect from './toolbar/LegacySetupRedirect.jsx';

const Finanzas = lazyWithRetry(() => import('./pages/Finanzas'));
const Propiedades = lazyWithRetry(() => import('./pages/Propiedades'));
const Transacciones = lazyWithRetry(() => import('./pages/Transacciones'));
const Inquilinos = lazyWithRetry(() => import('./pages/Inquilinos'));
const Contratos = lazyWithRetry(() => import('./pages/Contratos'));
const Inventario = lazyWithRetry(() => import('./pages/Inventario'));
const Recurrente = lazyWithRetry(() => import('./pages/Recurrente'));
const Inversiones = lazyWithRetry(() => import('./pages/Inversiones'));
const Dolares = lazyWithRetry(() => import('./pages/Dolares'));
const Creditos = lazyWithRetry(() => import('./pages/Creditos'));
const Autos = lazyWithRetry(() => import('./pages/Autos'));
const MercadoPagoCallbackPage = lazyWithRetry(() =>
  import('./pages/MercadoPagoCallbackPage.jsx').then((m) => ({ default: m.MercadoPagoCallbackPage }))
);

/** Rutas de Caja que no piden sesión. */
export const cajaPublicRoutes = (
  <Route path="/mercadopago/callback" element={<MercadoPagoCallbackPage />} />
);

/** Rutas propias de Caja, con sesión iniciada. Las usan esta app y apps/unificada. */
export const cajaRoutes = (
  <>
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
  </>
);

/** Baja la pantalla de inicio antes de abrirla, para apps/unificada. */
export const preloadCaja = Finanzas.preload;
