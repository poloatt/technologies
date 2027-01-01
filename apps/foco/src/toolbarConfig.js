import {
  registerToolbarModules,
  registerAgendaBarSlots,
} from '@shared/navigation/toolbarRegistry';

import { matchTiempoSection } from '@shared/navigation/tiempoToolbarPaths';

import {

  TareasToolbarCenter,

  TiempoToolbarActions,

} from './features/toolbar';




registerToolbarModules([

  {

    id: 'tareas',

    match: (path) => matchTiempoSection(path) === 'tareas',

    center: TareasToolbarCenter,

    centerDesktop: true,

    right: null,

  },

  {

    id: 'archivo',

    match: (path) => path === '/archivo' || path.startsWith('/archivo/'),

    center: null,

    centerDesktop: false,

    right: null,

  },

]);



registerAgendaBarSlots({
  focoCenterActions: TiempoToolbarActions,
});




