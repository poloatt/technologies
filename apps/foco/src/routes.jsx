import React from 'react';
import { Navigate, Route } from 'react-router-dom';
import { lazyWithRetry } from '@shared/utils/lazyWithRetry.jsx';

const Tareas = lazyWithRetry(() => import('./pages/Tareas'));
const Archivo = lazyWithRetry(() => import('./pages/Archivo'));

/** Rutas propias de Foco, con sesión iniciada. Las usan esta app y apps/unificada. */
export const focoRoutes = (
  <>
    <Route path="/foco" element={<Navigate to="/tareas" replace />} />
    <Route path="/agenda" element={<Navigate to="/tareas" replace />} />
    <Route path="/rutinas" element={<Navigate to="/tareas" replace state={{ openRutinas: true }} />} />
    <Route path="/objetivos" element={<Navigate to="/tareas" replace state={{ openObjetivos: true }} />} />
    <Route path="/proyectos" element={<Navigate to="/objetivos" replace />} />
    <Route path="/tiempo/proyectos" element={<Navigate to="/objetivos" replace />} />
    <Route path="/tiempo/objetivos" element={<Navigate to="/objetivos" replace />} />
    <Route path="/tareas" element={<Tareas />} />
    <Route path="/archivo" element={<Archivo />} />
  </>
);

/** Baja la pantalla de inicio antes de abrirla, para apps/unificada. */
export const preloadFoco = Tareas.preload;
