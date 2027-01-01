import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.jsx'
// Cada app registra sus barras al importarse; el registro de Shared las suma
import './toolbarConfig.js'
import '@caja/toolbarConfig.js'
import '@pulso/toolbarConfig.js'
import '@shared/index.css'
import { AuthProvider } from '@shared/context/AuthContext'
import { ActionHistoryProvider } from '@shared/context/ActionHistoryContext'
import { ActionHistoryRoutesProvider } from '@shared/context/ActionHistoryRoutesContext.jsx'
import { focoRoutesMap } from './actionHistoryRoutes.js'
import { pulsoRoutesMap } from '@pulso/actionHistoryRoutes.js'

window.APP_CONFIG = { name: 'Foco', title: 'Foco' }

// Caja no va acá: su deshacer registra las escrituras (CajaUndoHost, en UnifiedLayout)
const routesMap = { ...focoRoutesMap, ...pulsoRoutesMap }

ReactDOM.createRoot(document.getElementById('root')).render(
  <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <AuthProvider>
      <ActionHistoryProvider>
        <ActionHistoryRoutesProvider routesMap={routesMap}>
          <App />
        </ActionHistoryRoutesProvider>
      </ActionHistoryProvider>
    </AuthProvider>
  </BrowserRouter>
)
