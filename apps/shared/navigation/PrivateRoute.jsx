import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useEffect } from 'react';
import { AppLoadingScreen } from '../components/common';
import { snackbar } from '../components/common/snackbarUtils';

export function PrivateRoute() {
  const { user, loading, error } = useAuth();
  const location = useLocation();

  useEffect(() => {
    if (error && error.response?.status !== 401) {
      snackbar.error('Error de conexión');
    }
  }, [error]);

  if (loading && !user) {
    return <AppLoadingScreen />;
  }

  if (user) {
    return <Outlet />;
  }

  return <Navigate to="/login" state={{ from: location.pathname }} replace />;
}

export default PrivateRoute;
