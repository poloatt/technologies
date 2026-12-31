import { useEffect, useMemo, useRef } from 'react';
import { useAPI } from '@shared/hooks/useAPI';
import { getPeriodRange } from '../transacciones/transaccionesPeriodUtils';

const EMPTY = {
  dineroEnCuenta: 0,
  dineroEnCuentaFuente: 'ledger',
  dineroEnCuentaActualizadoEn: null,
  reservado: 0,
  invertido: 0,
  rendimientos: 0,
  rendimientosPeriodo: 0,
  pesosPorDolaresPeriodo: 0,
  dolares: 0,
  credito: 0,
  ingresosPeriodo: 0,
  egresosPeriodo: 0,
  flujoPeriodo: 0,
  multimoneda: false,
  porMoneda: [],
  carga: null,
  control: null,
};

/** Cada cuánto se vuelve a mirar mientras se carga el historial. */
const REFRESCO_CARGA_MS = 30000;

/**
 * Saldos acumulados de la cuenta Mercado Pago al cierre del período (`preset`).
 * `dineroEnCuenta` es el saldo real de MP cuando hay lectura reciente (`dineroEnCuentaFuente`).
 * `rendimientosPeriodo` es lo acreditado dentro del período, no el acumulado.
 * Solo consulta mientras `enabled`; se refresca cuando cambian las transacciones.
 */
export function useSaldosCuenta({ enabled = true, cuentaId, preset } = {}) {
  const params = useMemo(() => {
    const next = {};
    if (cuentaId) next.cuenta = cuentaId;
    if (preset) {
      const range = getPeriodRange(preset);
      next.fechaInicio = range.fechaInicio;
      next.fechaFin = range.fechaFin;
    }
    return next;
  }, [cuentaId, preset]);

  const { data, loading, error, refetch } = useAPI(
    enabled ? '/api/transacciones/saldos' : null,
    {
      params,
      enableCache: true,
      cacheDuration: 60000,
    },
  );

  useEffect(() => {
    if (!enabled) return undefined;
    const onRefresh = () => refetch();
    window.addEventListener('transaccionesRefreshed', onRefresh);
    return () => window.removeEventListener('transaccionesRefreshed', onRefresh);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, refetch]);

  // Mientras se carga el historial se actualiza solo; al terminar avisa al resto de la pantalla.
  const cargando = enabled && data?.carga?.estado === 'CARGANDO';
  const refetchRef = useRef(refetch);
  refetchRef.current = refetch;
  const estabaCargando = useRef(false);
  useEffect(() => {
    if (!cargando) {
      if (estabaCargando.current && data) window.dispatchEvent(new CustomEvent('transaccionesRefreshed'));
      estabaCargando.current = false;
      return undefined;
    }
    estabaCargando.current = true;
    const id = setInterval(() => refetchRef.current(), REFRESCO_CARGA_MS);
    return () => clearInterval(id);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cargando]);

  const rangeMatches = !preset || (
    !!data
    && data.fechaInicio === params.fechaInicio
    && data.fechaFin === params.fechaFin
  );

  return {
    saldos: data && rangeMatches ? { ...EMPTY, ...data } : null,
    loading: enabled && (!rangeMatches ? (loading || !error) : loading),
    error: enabled ? error : null,
  };
}
