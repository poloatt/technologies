import React from 'react';
import { Navigate, Route } from 'react-router-dom';
import { lazyWithRetry } from '@shared/utils/lazyWithRetry.jsx';

const Data = lazyWithRetry(() => import('./pages/Data'));
const Nutricion = lazyWithRetry(() => import('./pages/Nutricion'));
const Lab = lazyWithRetry(() => import('./pages/Lab'));
const Salud = lazyWithRetry(() => import('./pages/Salud'));

/** Rutas propias de Pulso, con sesión iniciada. Las usan esta app y apps/unificada. */
export const pulsoRoutes = (
  <>
    <Route path="/data" element={<Data />} />
    <Route path="/nutricion" element={<Nutricion />} />
    <Route path="/lab" element={<Lab />} />
    <Route path="/datacorporal" element={<Navigate to="/data" replace />} />
    <Route path="/dieta" element={<Navigate to="/nutricion" replace />} />
    <Route path="/salud" element={<Salud />} />
  </>
);

/** Baja la pantalla de inicio antes de abrirla, para apps/unificada. */
export const preloadPulso = Data.preload;
