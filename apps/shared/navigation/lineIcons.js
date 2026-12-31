import { createElement, forwardRef } from 'react';
import SvgIcon from '@mui/material/SvgIcon';

/** Grosor sobre la grilla de 24: fino, pero legible a 20 px en gris. */
const STROKE_WIDTH = 0.9;

/**
 * Ícono de trazo fino. Se usa igual que uno de @mui/icons-material.
 * @param {string} name
 * @param {string} main - Trazo principal
 * @param {string} [detail] - Trazo secundario, más tenue
 * @param {{ dot?: number[], transform?: string }} [options] - dot: punto lleno [cx, cy, r]
 */
function lineIcon(name, main, detail, { dot, transform } = {}) {
  const LineIcon = forwardRef((props, ref) => createElement(
    SvgIcon,
    { ...props, ref },
    createElement(
      'g',
      {
        transform,
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: STROKE_WIDTH,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      },
      createElement('path', { d: main }),
      detail && createElement('path', { d: detail, opacity: 0.55 }),
      dot && createElement('circle', { cx: dot[0], cy: dot[1], r: dot[2], fill: 'currentColor', stroke: 'none' }),
    ),
  ));
  LineIcon.displayName = `LineIcon(${name})`;
  return LineIcon;
}

const CIRCLE = 'M12 2.75A9.25 9.25 0 1 1 12 21.25 9.25 9.25 0 0 1 12 2.75Z';
/** Los tres arcos de Foco, dentro del círculo. En la carga (FocoLoader) y en el ícono instalado van sin círculo. */
const FOCO_ARCS = 'M13.34 6.62A5.55 5.55 0 0 1 17.33 13.53M15.99 15.85A5.55 5.55 0 0 1 8.01 15.85M6.67 13.53A5.55 5.55 0 0 1 10.66 6.62';
const PESO = 'M14.7 9.5C14.4 8.3 13.4 7.6 12 7.6 10.4 7.6 9.3 8.5 9.3 9.8 9.3 12.8 14.8 11.2 14.8 14.2 14.8 15.6 13.6 16.4 12 16.4 10.5 16.4 9.4 15.7 9.1 14.5M12 5.9V7.6M12 16.4V18.1';

export const brandIcons = {
  foco: lineIcon('foco', CIRCLE + FOCO_ARCS, null, { dot: [12, 12, 1.5] }),
  caja: lineIcon('caja', CIRCLE + PESO),
  pulso: lineIcon('pulso', `${CIRCLE}M2.75 12H7.5C8.5 12 8.8 8 10 8S12.4 16 13.7 16 15.3 12 16.5 12H21.25`),
  /** Petirrojo en vuelo. Sin círculo: Robin es el agente, no una app más. */
  robin: lineIcon(
    'robin',
    'M22 9.6 19.4 8.3C18.5 6.8 16.8 6.6 15.3 7.6L12.4 9.6C10.8 6.2 7.8 3.8 3.4 3 3.6 7.2 5 10.4 7.9 12.7L2.4 16.6C10 18.4 18.2 17.2 19.6 10.7ZM12.4 9.6C12.3 11.4 10.6 12.7 7.9 12.7M19.6 10.7C16.8 11 15.2 13 14.4 16.3',
    null,
    { dot: [16.9, 9, 0.75], transform: 'translate(-0.2 1.4)' },
  ),
};

export const lineIcons = {
  peso: lineIcon('peso', PESO, null, { transform: 'translate(12 12) scale(1.35) translate(-12 -12)' }),
  wallet: lineIcon('wallet', 'M17.5 6.75V5.5A1.75 1.75 0 0 0 15.75 3.75H5.75A2.25 2.25 0 0 0 3.5 6V17A3 3 0 0 0 6.5 20H17.5A3 3 0 0 0 20.5 17V9.75A3 3 0 0 0 17.5 6.75H6',
    'M20.5 11.25H16.4A2.1 2.1 0 0 0 16.4 15.45H20.5'),
  repeat: lineIcon('repeat', 'M4 11.25A4.75 4.75 0 0 1 8.75 6.5H20M20 12.75A4.75 4.75 0 0 1 15.25 17.5H4',
    'M17.25 3.75 20 6.5 17.25 9.25M6.75 14.75 4 17.5 6.75 20.25'),
  accountBalance: lineIcon('accountBalance', 'M3.5 9 12 3.75 20.5 9ZM3.5 20H20.5',
    'M6.5 12V17M12 12V17M17.5 12V17'),
  trendingUp: lineIcon('trendingUp', 'M3 17.5C6.5 17 7.5 11.5 10.25 11.5S13 14.5 15 14C17.5 13.4 18.5 9.5 21 6.5',
    'M16.5 6.5H21V11'),
  currencyExchange: lineIcon('currencyExchange', 'M3.7 9.3A8.75 8.75 0 0 1 20 8.5M20.3 14.7A8.75 8.75 0 0 1 4 15.5',
    'M20.25 4.75V8.5H16.5M3.75 19.25V15.5H7.5M14 10.2C13.8 9.4 13 8.9 12 8.9 10.8 8.9 10 9.6 10 10.5 10 12.7 14 11.4 14 13.6 14 14.5 13.1 15.1 12 15.1 10.9 15.1 10.1 14.6 9.9 13.7M12 7.6V8.9M12 15.1V16.4'),
  creditCard: lineIcon('creditCard', 'M6 5H18A3 3 0 0 1 21 8V16A3 3 0 0 1 18 19H6A3 3 0 0 1 3 16V8A3 3 0 0 1 6 5Z',
    'M3 9.5H21M6.75 15H9.75'),
  personSearch: lineIcon('personSearch', 'M10 3.75A3.5 3.5 0 1 1 10 10.75 3.5 3.5 0 0 1 10 3.75ZM3 19.75C3 16.4 5.8 14.25 9.75 14.25',
    'M16.25 13.25A3 3 0 1 1 16.25 19.25 3 3 0 0 1 16.25 13.25ZM18.4 18.4 20.75 20.75'),
  apartment: lineIcon('apartment', 'M6 20.25V6.25A2.5 2.5 0 0 1 8.5 3.75H15.5A2.5 2.5 0 0 1 18 6.25V20.25M3.5 20.25H20.5',
    'M9.75 8H10.25M13.75 8H14.25M9.75 12H10.25M13.75 12H14.25M10.25 20.25V17.75A1.75 1.75 0 0 1 13.75 17.75V20.25'),
  description: lineIcon('description', 'M13.75 3.5H8A2.5 2.5 0 0 0 5.5 6V18A2.5 2.5 0 0 0 8 20.5H16A2.5 2.5 0 0 0 18.5 18V8.25Z',
    'M13.75 3.5V6.5A1.75 1.75 0 0 0 15.5 8.25H18.5M9 13H15M9 16.5H12.5'),
  person: lineIcon('person', 'M12 3.75A4 4 0 1 1 12 11.75 4 4 0 0 1 12 3.75ZM4.5 20.25C4.5 17 7.6 14.75 12 14.75S19.5 17 19.5 20.25'),
  inventory: lineIcon('inventory', 'M4.75 4.25H19.25A1.25 1.25 0 0 1 20.5 5.5V8.5H3.5V5.5A1.25 1.25 0 0 1 4.75 4.25ZM4.75 8.5V17A2.75 2.75 0 0 0 7.5 19.75H16.5A2.75 2.75 0 0 0 19.25 17V8.5',
    'M9.75 12.25H14.25'),
  car: lineIcon('car', 'M2.75 16.5V13.75C2.75 12.4 3.6 11.7 5 11.4L7.6 8.2A3 3 0 0 1 9.9 7H13.4A3 3 0 0 1 15.6 8L18.4 11.2C20.4 11.5 21.25 12.6 21.25 14.25V16.5H19M15 16.5H9M5 16.5H2.75',
    'M7 14.5A2 2 0 1 1 7 18.5 2 2 0 0 1 7 14.5ZM17 14.5A2 2 0 1 1 17 18.5 2 2 0 0 1 17 14.5ZM5 11.4H18.4'),
  monitorHeart: lineIcon('monitorHeart', 'M6 4.75H18A3 3 0 0 1 21 7.75V16.25A3 3 0 0 1 18 19.25H6A3 3 0 0 1 3 16.25V7.75A3 3 0 0 1 6 4.75Z',
    'M6.25 12H8.75L10.5 8.75 13.5 15.25 15.25 12H17.75'),
  restaurant: lineIcon('restaurant', 'M7.75 11V20.5M17.25 20.5V3.5C14.9 4.75 13.75 7.6 13.75 10.75V13.25H17.25',
    'M5 3.5V8.25A2.75 2.75 0 0 0 10.5 8.25V3.5M7.75 3.5V11'),
  science: lineIcon('science', 'M10 3.5V9.25L4.9 17.4A2 2 0 0 0 6.6 20.5H17.4A2 2 0 0 0 19.1 17.4L14 9.25V3.5M8.75 3.5H15.25',
    'M7.4 14.25C9.4 13 10.6 15.5 12.6 14.75 14 14.25 15 13.5 16.6 14.25'),
  checkCircle: lineIcon('checkCircle', 'M12 2.75A9.25 9.25 0 1 1 12 21.25 9.25 9.25 0 0 1 12 2.75ZM8 12.4 10.8 15.1 16 9.3'),
  tune: lineIcon('tune', 'M3.5 7.5H12.25M16.75 7.5H20.5M3.5 16.5H7.25M11.75 16.5H20.5',
    'M14.5 5.25A2.25 2.25 0 1 1 14.5 9.75 2.25 2.25 0 0 1 14.5 5.25ZM9.5 14.25A2.25 2.25 0 1 1 9.5 18.75 2.25 2.25 0 0 1 9.5 14.25Z'),
  accountCircle: lineIcon('accountCircle', 'M12 2.75A9.25 9.25 0 1 1 12 21.25 9.25 9.25 0 0 1 12 2.75Z',
    'M12 6.75A3 3 0 1 1 12 12.75 3 3 0 0 1 12 6.75ZM6 19C7 16.9 9.2 15.6 12 15.6S17 16.9 18 19'),
  manageAccounts: lineIcon('manageAccounts', 'M10 3.75A3.5 3.5 0 1 1 10 10.75 3.5 3.5 0 0 1 10 3.75ZM3 19.75C3 16.4 5.8 14.25 9.75 14.25',
    'M13 15.5H15M18 15.5H20.5M16.5 14A1.5 1.5 0 1 1 16.5 17 1.5 1.5 0 0 1 16.5 14ZM13 19.75H20.5'),
  calendar: lineIcon('calendar', 'M6.5 5H17.5A3 3 0 0 1 20.5 8V17.5A3 3 0 0 1 17.5 20.5H6.5A3 3 0 0 1 3.5 17.5V8A3 3 0 0 1 6.5 5Z', 'M3.5 9.75H20.5M8 3V6.5M16 3V6.5'),
  target: lineIcon('target', CIRCLE, 'M12 7A5 5 0 1 1 12 17 5 5 0 0 1 12 7Z', { dot: [12, 12, 1.2] }),
  folder: lineIcon('folder', 'M3 7.5A2.5 2.5 0 0 1 5.5 5H9L11.25 7.25H18.5A2.5 2.5 0 0 1 21 9.75V16.5A2.5 2.5 0 0 1 18.5 19H5.5A2.5 2.5 0 0 1 3 16.5Z'),
};
