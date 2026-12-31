import React from 'react';
import { Navigate, Route } from 'react-router-dom';

const Data = React.lazy(() => import('./pages/Data'));
const Nutricion = React.lazy(() => import('./pages/Nutricion'));
const Lab = React.lazy(() => import('./pages/Lab'));
const Salud = React.lazy(() => import('./pages/Salud'));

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
