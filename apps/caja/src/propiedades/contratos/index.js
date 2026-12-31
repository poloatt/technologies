// Componentes principales
export { ContratoPropiedadSection, ContratoHabitacionSection, ContratoInquilinosSection, ContratoMontosSection } from './ContratosSection';
export { TIPO_ALQUILER } from './tipoAlquiler';
export { default as ContratoCuotasSection } from './ContratoCuotasSection';
export { default as ContratoDetail } from './ContratoDetail';
export { default as ContratoForm } from './ContratoForm';
export { default as EstadoFinanzasContrato } from './EstadoFinanzasContrato';

// Hooks
export { useContratoData } from './useContratoData.js';

// Contexto
export { CuotasProvider, useCuotasContext } from './CuotasContext.jsx';

// Utilidades
export * from './contratoUtils.js'; 