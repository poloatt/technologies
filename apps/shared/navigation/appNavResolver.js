/**
 * Navegación derivada de menuStructure.js
 *
 * Niveles Caja (assets):
 * - app: Caja (assets)
 * - hub: Finanzas (/finanzas), única raíz de la app
 * - branch: Propiedades e Inventario, se abren desde tarjetas del hub
 * - page: destinos de cada rama, se abren desde las tarjetas de su hub
 * Caja no aporta menús al chrome: el único menú es el switcher de apps.
 *
 * Foco/Pulso: subItems del módulo = páginas planas (sin rama intermedia).
 */

import { isUnifiedApp } from '../config/appMode.js';
import { modulos, getAppSwitcherItems } from './menuStructure';
import { getTiempoBottomNavItems } from './tiempoNavConfig';
import { isCajaToolbarPath } from './unifiedBarPaths';
import {
  findActiveModule,
  findActiveLevel1,
  getCurrentAppKey,
  getLevel2Children,
} from '../utils/navigationUtils';

/** @typedef {'branch' | 'page' | 'section'} NavLevel */

/**
 * @param {object} item - Nodo de menuStructure
 * @param {NavLevel} navLevel
 * @param {string|null} branchId
 */
function toNavItem(item, navLevel, branchId = null) {
  if (!item?.path) return null;
  return {
    id: item.id,
    path: item.path,
    label: item.title,
    iconKey: item.icon,
    navLevel,
    branchId,
    isUnderConstruction: !!item.isUnderConstruction,
  };
}

function getAssetsModule() {
  return modulos.find((m) => m.id === 'assets') || null;
}

function getCajaBranchNode(branchId) {
  return getAssetsModule()?.subItems?.find((s) => s.id === branchId) || null;
}

function pagesForBranch(branchId, { includeSelf = false } = {}) {
  const branch = getCajaBranchNode(branchId);
  if (!branch) return [];
  const nodes = includeSelf ? [branch, ...(branch.subItems || [])] : (branch.subItems || []);
  return nodes.map((page) => toNavItem(page, 'page', branchId)).filter(Boolean);
}

/** Páginas del hub Propiedades (/propiedades): la sección y sus hijas. */
export function getPropiedadesSectionPages() {
  return pagesForBranch('propiedades', { includeSelf: true });
}

/** Páginas del hub Inventario (/propiedades/inventario): la sección y sus hijas. */
export function getInventarioSectionPages() {
  return pagesForBranch('inventario', { includeSelf: true });
}

/** Subpáginas de una rama Caja (todas las del menú, incl. en construcción). */
export function getCajaBranchPages(branchId) {
  if (branchId === 'propiedades') return getPropiedadesSectionPages();
  if (branchId === 'inventario') return getInventarioSectionPages();
  return pagesForBranch(branchId);
}

function chromePages(pages, excludeIds = []) {
  const exclude = new Set(excludeIds);
  return pages.filter((page) => !page.isUnderConstruction && !exclude.has(page.id));
}

/**
 * Ítems para bottom nav móvil.
 * - Foco: páginas hijas (Tareas).
 * - Pulso: secciones del menú (Data, Nutrición, Lab).
 * - Caja: sin barra (navega por su hub). Fuera de sus rutas (Configuración), un ítem para volver.
 * - App única: las tres apps; las secciones de Pulso van en la barra superior.
 * En las apps separadas el switcher vive en AppsButton / sidebar, no en el footer.
 */
export function resolveBottomNavItems(appKey = getCurrentAppKey(), currentPath = '') {
  if (isUnifiedApp) return resolveAppNavItems();

  if (appKey === 'foco') {
    return getTiempoBottomNavItems();
  }

  if (appKey === 'pulso') {
    return resolveFlatModulePages('salud');
  }

  if (appKey === 'caja') {
    return isCajaToolbarPath(currentPath) ? [] : [toNavItem(getAssetsModule(), 'section')];
  }

  return resolveAppNavItems();
}

function resolveAppNavItems() {
  return getAppSwitcherItems().map((app) => ({
    id: app.id,
    path: app.path,
    label: app.title,
    iconKey: app.icon,
    navLevel: 'app',
    appKey: app.appKey,
    activePaths: app.activePaths,
  }));
}

/** Pages de Finanzas que viven en el hub, no en el toolbar. */
const FINANZAS_TOOLBAR_CENTER_EXCLUDE_IDS = ['transacciones', 'inversiones', 'dolares', 'creditos', 'recurrente'];

/**
 * Toolbar centro: solo los popups de Finanzas (Cuentas, Monedas, Contactos).
 * Propiedades e Inventario navegan por las tarjetas de su hub.
 */
export function resolveCajaToolbarCenterChildren(currentPath) {
  if (!isPathActive(currentPath, '/finanzas')) return [];
  return chromePages(getCajaBranchPages('finanzas'), FINANZAS_TOOLBAR_CENTER_EXCLUDE_IDS);
}

function isInventarioBranchRoute(pathname) {
  return (
    pathname === '/propiedades/inventario'
    || pathname.startsWith('/propiedades/inventario/')
    || pathname === '/propiedades/autos'
    || pathname.startsWith('/propiedades/autos/')
  );
}

export function isCajaPageActive(pathname, page) {
  if (!page) return false;
  if (page.id === 'finanzas') {
    return pathname === '/finanzas';
  }
  if (page.id === 'propiedades') {
    if (isInventarioBranchRoute(pathname)) {
      return false;
    }
    return pathname === '/propiedades' || pathname.startsWith('/propiedades/habitaciones');
  }
  if (page.id === 'inventario') {
    return isInventarioBranchRoute(pathname);
  }
  if (
    page.id === 'inventario-en-propiedades'
    || page.id === 'inventario-sin-ubicacion'
  ) {
    return isPathActive(pathname, page.path);
  }
  if (page.id === 'vehiculos') {
    return (
      pathname === '/propiedades/autos'
      || pathname.startsWith('/propiedades/autos/')
    );
  }
  return isPathActive(pathname, page.path);
}

export function isPathActive(pathname, path) {
  if (!path) return false;
  return pathname === path || pathname.startsWith(`${path}/`);
}

/** Secciones planas (Foco, Pulso): subItems del módulo. */
export function resolveFlatModulePages(moduleId) {
  const modulo = modulos.find((m) => m.id === moduleId);
  return (modulo?.subItems || [])
    .filter((item) => !item.isUnderConstruction)
    .map((item) => toNavItem(item, 'section'))
    .filter(Boolean);
}

/** Mapa id → { path, label, iconKey } para toolbars (Foco). */
export function resolveFlatModulePagesMap(moduleId) {
  return Object.fromEntries(
    resolveFlatModulePages(moduleId).map((t) => [
      t.id,
      { path: t.path, label: t.label, iconKey: t.iconKey },
    ]),
  );
}

/**
 * Destino del botón «atrás»: subpágina → hub de su sección → Finanzas.
 * Finanzas es la única raíz y no tiene «atrás».
 */
export function resolveCajaBranchHubPath(pathname) {
  if (pathname === '/finanzas') return null;
  if (pathname === '/propiedades' || pathname === '/propiedades/inventario') return '/finanzas';
  if (isInventarioBranchRoute(pathname)) return '/propiedades/inventario';
  if (isPathActive(pathname, '/propiedades')) return '/propiedades';
  if (isPathActive(pathname, '/finanzas')) return '/finanzas';
  return null;
}

/** Etiqueta del destino del botón atrás (tooltip). */
export function resolveCajaBranchHubLabel(pathname) {
  const hubPath = resolveCajaBranchHubPath(pathname);
  if (!hubPath) return null;
  if (hubPath === '/finanzas') return 'Finanzas';
  if (hubPath === '/propiedades') return 'Propiedades';
  return 'Inventario';
}
