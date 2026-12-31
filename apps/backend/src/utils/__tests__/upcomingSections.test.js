/** Secciones de «Luego»: se abren las cercanas y se recuerda lo que cambia el usuario. */
import {
  UPCOMING_SECTIONS_KEY, isUpcomingOpenByDefault, readUpcomingChoices, saveUpcomingChoices,
} from '@foco/features/tasks/utils/upcomingSections.js';

const abiertas = (...keys) => keys.filter((key) => isUpcomingOpenByDefault(key, keys));

test('al entrar se abre lo cercano o, si no hay, lo primero', () => {
  expect(abiertas('siguiente', 'semana', 'semanaProxima', 'mes', 'despues')).toEqual(['siguiente', 'semana']);
  expect(abiertas('semana', 'semanaProxima')).toEqual(['semana']);
  expect(abiertas('mes', 'despues')).toEqual(['mes']);
  expect(abiertas()).toEqual([]);
});

describe('lo elegido', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const usar = (value) => Object.defineProperty(globalThis, 'localStorage', { value, configurable: true });
  afterAll(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });

  test('se recuerda, y un valor dañado no rompe la lista', () => {
    const datos = new Map();
    usar({ getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => datos.set(k, v) });
    expect(readUpcomingChoices()).toEqual({});
    saveUpcomingChoices({ semana: false, mes: true });
    expect(readUpcomingChoices()).toEqual({ semana: false, mes: true });
    datos.set(UPCOMING_SECTIONS_KEY, '{roto');
    expect(readUpcomingChoices()).toEqual({});
  });

  test('sin almacenamiento sigue funcionando', () => {
    const falla = () => { throw new Error('bloqueado'); };
    usar({ getItem: falla, setItem: falla });
    expect(readUpcomingChoices()).toEqual({});
    expect(() => saveUpcomingChoices({ mes: true })).not.toThrow();
  });
});
