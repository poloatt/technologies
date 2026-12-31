import { registerToolbarModules } from '@shared/navigation/toolbarRegistry';
import { matchCajaSection } from './toolbar/cajaToolbarPaths.js';
import CajaToolbarLeft from './toolbar/CajaToolbarLeft.jsx';
import CajaToolbarCenter from './toolbar/CajaToolbarCenter.jsx';

registerToolbarModules([
  {
    id: 'caja',
    match: (path) => matchCajaSection(path) != null,
    left: CajaToolbarLeft,
    center: CajaToolbarCenter,
    centerDesktop: true,
  },
]);
