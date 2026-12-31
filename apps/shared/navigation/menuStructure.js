import React from 'react';
import { isUnifiedApp } from '../config/appMode.js';
import { TIEMPO_ICON_KEYS, TIEMPO_MODULE_ICON_KEY } from './tiempoIconKeys.js';
// import { icons } from './menuIcons'; // Ya no se usa icons directamente

/**
 * Niveles de navegación:
 * - App (Caja/Pulso/Foco): cambio en sidebar / AppsButton
 * - Hub (solo Caja): Finanzas, única raíz; Propiedades e Inventario se abren desde sus tarjetas
 * - Page: secciones de la app (Pulso/Foco) o destinos de cada hub de Caja
 * - Subpage (opcional): hijos de una page (p. ej. recurrentes bajo Transacciones), fuera del chrome
 */
export const modulos = [
  {
    id: 'assets',
    title: 'Caja',
    icon: 'dollarSign',
    path: '/finanzas',
    subItems: [
      {
        id: 'finanzas',
        title: 'Finanzas',
        icon: 'wallet',
        path: '/finanzas',
        subItems: [
          {
            id: 'transacciones',
            title: 'Transacciones',
            path: '/finanzas/transacciones',
            icon: 'moneyBag',
            canAdd: true,
            subItems: [
              {
                id: 'recurrente',
                title: 'Transacciones recurrentes',
                path: '/finanzas/recurrente',
                icon: 'repeat',
                canAdd: true,
              },
            ],
          },
          // Setups contextuales (popup desde Transacciones); siguen en hub + ruta dedicada.
          { id: 'cuentas', title: 'Cuentas', path: '/finanzas/cuentas', icon: 'accountBalance', canAdd: true },
          { id: 'monedas', title: 'Monedas', path: '/finanzas/monedas', icon: 'currency', canAdd: true },
          { id: 'inversiones', title: 'Inversiones', path: '/finanzas/inversiones', icon: 'inversiones' },
          { id: 'dolares', title: 'Dólares', path: '/finanzas/dolares', icon: 'dolares' },
          { id: 'creditos', title: 'Créditos', path: '/finanzas/creditos', icon: 'creditos' },
          { id: 'contactos', title: 'Contactos', path: '/finanzas/contactos', icon: 'personSearch' },
        ],
      },
      {
        id: 'propiedades',
        title: 'Propiedades',
        icon: 'apartment',
        path: '/propiedades',
        canAdd: true,
        subItems: [
          { id: 'contratos', title: 'Contratos', path: '/propiedades/contratos', icon: 'description', canAdd: true },
          { id: 'inquilinos', title: 'Inquilinos', path: '/propiedades/inquilinos', icon: 'person', canAdd: true },
        ],
      },
      {
        id: 'inventario',
        title: 'Inventario',
        icon: 'inventario',
        path: '/propiedades/inventario',
        // Sin canAdd: el alta necesita saber la ubicación, se elige en las hijas.
        subItems: [
          {
            id: 'inventario-en-propiedades',
            title: 'En propiedades',
            path: '/propiedades/inventario/en-propiedades',
            icon: 'apartment',
            canAdd: true,
          },
          {
            id: 'vehiculos',
            title: 'Autos',
            path: '/propiedades/autos',
            icon: 'auto',
            isUnderConstruction: true,
          },
          {
            id: 'inventario-sin-ubicacion',
            title: 'Sin locación',
            path: '/propiedades/inventario/sin-ubicacion',
            icon: 'inventario',
            canAdd: true,
          },
        ],
      },
    ]
  },
  {
    id: 'salud',
    title: 'Pulso',
    icon: 'pulso',
    path: '/data',
    subItems: [
      { id: 'data', title: 'Data', icon: 'monitorHeart', path: '/data', canAdd: true },
      { id: 'nutricion', title: 'Nutrición', icon: 'restaurant', path: '/nutricion', canAdd: true },
      { id: 'lab', title: 'Lab', icon: 'science', path: '/lab', canAdd: false }
    ]
  },
  {
    id: 'tiempo',
    title: 'Foco',
    icon: TIEMPO_MODULE_ICON_KEY,
    path: '/tareas',
    subItems: [
      { id: 'tareas', title: 'Tareas', icon: TIEMPO_ICON_KEYS.tareas, path: '/tareas', canAdd: true },
    ]
  },
  {
    id: 'setup',
    title: 'Setup',
    icon: 'settings',
    path: '/configuracion',
    subItems: [
      { id: 'perfil', title: 'Perfil', path: '/configuracion/perfil', icon: 'accountCircle' },
      { id: 'preferencias', title: 'Preferencias', path: '/configuracion/preferencias', icon: 'manageAccounts' }
    ]
  }
];

// Switcher de apps (sidebar desktop / AppsButton). Bottom nav móvil usa pages de la app activa.
export const bottomNavigationItems = [
  {
    id: 'assets',
    appKey: 'caja',
    title: 'Caja',
    icon: 'dollarSign',
    path: '/finanzas',
    type: 'module',
    activePaths: ['/', '/finanzas', '/propiedades']
  },
  {
    id: 'salud',
    appKey: 'pulso',
    title: 'Pulso',
    icon: 'pulso',
    path: '/data',
    type: 'module',
    activePaths: ['/data', '/nutricion', '/lab', '/datacorporal', '/dieta']
  },
  {
    id: 'tiempo',
    appKey: 'foco',
    title: 'Foco',
    icon: TIEMPO_MODULE_ICON_KEY,
    path: '/tareas',
    type: 'module',
    activePaths: ['/rutinas', '/objetivos', '/tareas', '/archivo']
  }
];

const UNIFIED_APP_ORDER = ['caja', 'foco', 'pulso'];

/** Apps en el orden en que se muestran en los selectores. */
export function getAppSwitcherItems() {
  if (!isUnifiedApp) return bottomNavigationItems;
  return UNIFIED_APP_ORDER.map((appKey) => bottomNavigationItems.find((app) => app.appKey === appKey));
}

// Helpers adaptados
export const getBottomNavigationItems = () => {
  return bottomNavigationItems.map(item => ({
    ...item,
    icon: item.icon
  }));
};

export const getModulos = () => {
  return modulos.map(item => ({
    ...item,
    icon: item.icon
  }));
};

// Para obtener solo los módulos (primer nivel)
export const getRootModules = () => {
  return modulos;
}; 