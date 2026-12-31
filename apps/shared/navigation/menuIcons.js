import { brandIcons, lineIcons } from './lineIcons';
import {
  HotelOutlined,
  AccessTimeOutlined,
  EventNoteOutlined,
  ArchiveOutlined,
  FitnessCenterOutlined, // pesa de gym para rutinas
  CleaningServicesOutlined,
  SelfImprovementOutlined,
  ExpandLess,
  ExpandMore,
  FiberManualRecordOutlined,
  KeyboardBackspaceOutlined,
  BedOutlined, // icono de cama para habitaciones
  ConstructionOutlined, // icono de construcción
  AddOutlined // icono de agregar
} from '@mui/icons-material';

export const icons = {
  trendingUp: lineIcons.trendingUp,
  wallet: lineIcons.wallet,
  currency: brandIcons.caja, // $ / peso en círculo (Monedas)
  repeat: lineIcons.repeat,
  personSearch: lineIcons.personSearch,
  apartment: lineIcons.apartment,
  person: lineIcons.person,
  description: lineIcons.description,
  hotel: HotelOutlined,
  health: brandIcons.pulso, // alias marca Pulso
  pulso: brandIcons.pulso, // ECG en círculo — marca app Pulso
  monitorHeart: lineIcons.monitorHeart, // monitor + ECG — sección data corporal
  science: lineIcons.science,
  restaurant: lineIcons.restaurant,
  foco: brandIcons.foco, // punto y tres arcos en círculo — marca app Foco
  robin: brandIcons.robin, // petirrojo en vuelo — agente
  accessTime: AccessTimeOutlined, // reloj (hábitos mensuales)
  eventNote: EventNoteOutlined,
  calendarToday: lineIcons.calendar,
  agenda: lineIcons.calendar, // alias calendario (vista agenda en Tareas)
  folder: lineIcons.folder,
  objetivo: lineIcons.target, // objetivos / proyectos (diana; fuente única; ver tiempoNavConfig)
  proyecto: lineIcons.target, // alias legacy
  task: lineIcons.checkCircle, // check en círculo (estilo Google Tasks)
  archive: ArchiveOutlined,
  settings: lineIcons.tune,
  manageAccounts: lineIcons.manageAccounts,
  accountCircle: lineIcons.accountCircle,
  accountBalance: lineIcons.accountBalance,
  auto: lineIcons.car, // auto
  inversiones: lineIcons.trendingUp, // flecha hacia arriba
  dolares: lineIcons.currencyExchange,
  creditos: lineIcons.creditCard,
  inventario: lineIcons.inventory, // caja de inventario
  moneyBag: lineIcons.peso, // bolsa de dinero (finanzas)
  fitnessCenter: FitnessCenterOutlined, // pesa de gym para rutinas
  cleaningServices: CleaningServicesOutlined,
  selfImprovement: SelfImprovementOutlined,
  bankConnections: lineIcons.wallet, // billetera digital
  expandLess: ExpandLess,
  expandMore: ExpandMore,
  fiberManualRecord: FiberManualRecordOutlined,
  arrowBack: KeyboardBackspaceOutlined,
  dollarSign: brandIcons.caja, // $ en círculo — marca app Caja
  bed: BedOutlined, // icono de cama para habitaciones
  construction: ConstructionOutlined, // icono de construcción
  add: AddOutlined // icono de agregar
};

// Función helper para obtener el icono por clave
export const getIconByKey = (iconKey) => {
  if (!iconKey || typeof iconKey !== 'string') {
    console.warn(`getIconByKey: iconKey inválido:`, iconKey);
    return icons.folder;
  }
  
  const icon = icons[iconKey];
  if (!icon) {
    console.warn(`getIconByKey: icono no encontrado para clave: "${iconKey}"`);
    return icons.folder;
  }
  
  return icon;
};

// Función helper para verificar si una ruta está activa
export const isRouteActive = (currentPath, activePaths) => {
  if (Array.isArray(activePaths)) {
    return activePaths.some(path => {
      if (path === '/') {
        return (
          currentPath === '/'
          || currentPath.startsWith('/finanzas')
          || currentPath.startsWith('/propiedades')
        );
      }
      return currentPath === path || currentPath.startsWith(path + '/');
    });
  }
  return currentPath === activePaths || currentPath.startsWith(activePaths + '/');
}; 