import {
  registerToolbarModules,
  registerAgendaBarSlots,
} from '@shared/navigation/toolbarRegistry';

import { matchTiempoSection } from '@shared/navigation/tiempoToolbarPaths';

import {

  TareasToolbarCenter,

  TiempoToolbarRight,

  TiempoToolbarActions,

} from './features/toolbar';




registerToolbarModules([

  {

    id: 'tareas',

    match: (path) => matchTiempoSection(path) === 'tareas',

    center: TareasToolbarCenter,

    centerDesktop: true,

    right: TiempoToolbarRight,

  },

  {

    id: 'archivo',

    match: (path) => path === '/archivo' || path.startsWith('/archivo/'),

    center: null,

    centerDesktop: false,

    right: TiempoToolbarRight,

  },

]);



registerAgendaBarSlots({
  focoCenterActions: TiempoToolbarActions,
});




