import { afterEach, describe, expect, it, jest } from '@jest/globals';

/** Carga la navegación compartida como la compila cada app. */
async function load({ unified, url }) {
  jest.resetModules();
  const { hostname, port, pathname } = new URL(url);
  const store = new Map();
  globalThis.window = { location: { hostname, port, pathname, assign: jest.fn() } };
  globalThis.sessionStorage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
    removeItem: (key) => store.delete(key),
  };
  jest.unstable_mockModule('@shared/config/appMode.js', () => ({ isUnifiedApp: unified }));
  jest.unstable_mockModule('@shared/config/envConfig.js', () => ({
    default: {
      frontendUrls: {
        foco: 'https://foco.attadia.com',
        caja: 'https://caja.attadia.com',
        pulso: 'https://pulso.attadia.com',
      },
    },
  }));
  const utils = await import('@shared/utils/navigationUtils.js');
  const memory = await import('@shared/navigation/lastAppPath.js');
  const nav = await import('@shared/navigation/appNavResolver.js');
  return { ...utils, ...memory, ...nav, goTo: (path) => { window.location.pathname = path; } };
}

afterEach(() => {
  delete globalThis.window;
  delete globalThis.sessionStorage;
});

describe('app única en foco.attadia.com', () => {
  const at = (path) => load({ unified: true, url: `https://foco.attadia.com${path}` });

  it('la app activa sale de la ruta', async () => {
    const nav = await at('/finanzas/dolares');
    expect(nav.getCurrentAppKey()).toBe('caja');
    nav.goTo('/lab');
    expect(nav.getCurrentAppKey()).toBe('pulso');
    nav.goTo('/archivo');
    expect(nav.getCurrentAppKey()).toBe('foco');
  });

  it('Configuración se queda en la app desde la que se abrió', async () => {
    const nav = await at('/configuracion/perfil');
    expect(nav.getCurrentAppKey()).toBe('foco');
    nav.rememberLastAppPath('caja', '/propiedades');
    expect(nav.getCurrentAppKey()).toBe('caja');
  });

  it('navega sin salir del sitio', async () => {
    const nav = await at('/tareas');
    const navigate = jest.fn();
    nav.navigateToAppPath(navigate, '/finanzas');
    expect(navigate).toHaveBeenCalledWith('/finanzas');
    expect(window.location.assign).not.toHaveBeenCalled();
    expect(nav.buildAppUrl('caja', '/finanzas')).toBe('/finanzas');
  });

  it('al volver a una app abre su última pantalla, y dentro de ella va al inicio', async () => {
    const nav = await at('/tareas');
    const navigate = jest.fn();
    nav.navigateToApp(navigate, 'caja', '/finanzas');
    expect(navigate).toHaveBeenLastCalledWith('/finanzas');

    nav.rememberLastAppPath('caja', '/finanzas/transacciones?cuenta=1');
    nav.navigateToApp(navigate, 'caja', '/finanzas');
    expect(navigate).toHaveBeenLastCalledWith('/finanzas/transacciones?cuenta=1');

    nav.goTo('/finanzas/transacciones');
    nav.navigateToApp(navigate, 'caja', '/finanzas');
    expect(navigate).toHaveBeenLastCalledWith('/finanzas');
  });

  it('el footer es Caja, Foco y Pulso en cualquier ruta', async () => {
    const nav = await at('/finanzas');
    ['/tareas', '/finanzas', '/lab', '/configuracion'].forEach((path) => {
      nav.goTo(path);
      expect(nav.resolveBottomNavItems(undefined, path).map((item) => item.label)).toEqual(['Caja', 'Foco', 'Pulso']);
    });
  });
});

describe('apps separadas', () => {
  it('foco.attadia.com sigue siendo Foco y sale a Caja por su dominio', async () => {
    const nav = await load({ unified: false, url: 'https://foco.attadia.com/tareas' });
    const navigate = jest.fn();
    expect(nav.getCurrentAppKey()).toBe('foco');
    nav.navigateToApp(navigate, 'caja', '/finanzas');
    expect(navigate).not.toHaveBeenCalled();
    expect(window.location.assign).toHaveBeenCalledWith('https://caja.attadia.com/finanzas');
  });

  it('conservan su footer', async () => {
    const nav = await load({ unified: false, url: 'https://foco.attadia.com/tareas' });
    const labels = (app, path) => nav.resolveBottomNavItems(app, path).map((item) => item.label);
    expect(labels('foco', '/tareas')).toEqual(['Tareas']);
    expect(labels('pulso', '/data')).toEqual(['Data', 'Nutrición', 'Lab']);
    expect(labels('caja', '/finanzas')).toEqual([]);
    expect(labels('caja', '/configuracion')).toEqual(['Caja']);
  });
});
