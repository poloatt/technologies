import { useEffect, useState } from 'react';
import { Box, Typography, useTheme } from '@mui/material';
import { useValuesVisibility } from '@shared/context/ValuesVisibilityContext';
import { hubEyebrowSx, hubSupportAmountSx, FONT_SIZE } from '@shared/tipografia';
import FinanzasPagePeriodHeader, { finanzasPageSummarySectionSx } from '../FinanzasPagePeriodHeader';
import {
  AccountBalanceWalletOutlined,
  AttachMoneyRounded,
  CreditCardRounded,
  RequestQuoteOutlined,
  SouthRounded,
  NorthRounded,
  SwapVertRounded,
  TrendingUpRounded,
} from '@mui/icons-material';
import { HubAccountBlock } from '@shared/components/hub';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAPI } from '@shared/hooks/useAPI';
import { useCuentaMostrada } from '../cuentas/useCuentaMostrada';
import { useSaldosCuenta } from '../cuentas/useSaldosCuenta';
import {
  SECCION_DEUDA,
  SECCION_PERIODO,
  SECCION_SALDOS,
  getBloquesSaldos,
  getItemsMultimoneda,
} from '../cuentas/tiposCuentaSaldos';
import { DEFAULT_USD_COLOR } from '../monedas/monedaConstants';
import {
  creditosCuentaPath,
  dolaresCuentaPath,
  getTransaccionesPath,
  inversionesVistaPath,
  resolveFinanzasBranch,
  transaccionesCuentaFilterPath,
} from '../finanzasDeepLink';
import { useSectionPeriod } from '../hub/finanzasHubPeriod';
import {
  DEFAULT_PERIOD_PRESET,
  FLUJO_PERIOD_MODES,
  formatMonto,
  formatPeriodSpan,
  formatSaldoFuente,
  formatSaldosCorte,
  formatUsdMonto,
  getPeriodRange,
} from './transaccionesPeriodUtils';
import { useTransaccionesPeriodStats } from './useTransaccionesPeriodStats';
import PeriodControl from './PeriodPicker';
import AvisoSalidasCbu from './AvisoSalidasCbu';
import PrestamoTotalDialog from './PrestamoTotalDialog';
import CargaMercadoPago from './CargaMercadoPago';
import ControlMercadoPago from './ControlMercadoPago';
import { textoAlDia, vistaDeCarga } from './estadoCarga';

const fechaCorta = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', timeZone: 'America/Argentina/Buenos_Aires' });

const tituloPrestamo = (p) => `${p.clase === 'RAPIDO' ? 'Dinero rápido' : 'Préstamo'} · ${fechaCorta.format(new Date(p.fecha))}`;

const EMPTY_MONEDA = {
  monedaId: null,
  codigo: '',
  simbolo: '$',
  color: '#4CAF50',
  ingresos: 0,
  egresos: 0,
  balance: 0,
  porDia: [],
};

export { PeriodControl };

function MonedaControl({ monedas, activaId, onChange }) {
  if (monedas.length < 2) return null;
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }} role="group" aria-label="Moneda">
      {monedas.map((moneda) => {
        const selected = moneda.monedaId === activaId;
        const accent = moneda.color || '#4CAF50';
        return (
          <Box
            key={moneda.monedaId}
            component="button"
            type="button"
            onClick={() => onChange(moneda.monedaId)}
            aria-pressed={selected}
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.625,
              border: '1px solid',
              borderColor: selected ? accent : 'divider',
              bgcolor: selected ? 'action.selected' : 'transparent',
              color: 'text.primary',
              borderRadius: 1.5,
              px: 1,
              py: 0.375,
              cursor: 'pointer',
              font: 'inherit',
              fontSize: FONT_SIZE.sm,
              fontWeight: 600,
            }}
          >
            <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: accent, flex: '0 0 auto' }} />
            {moneda.codigo}
          </Box>
        );
      })}
    </Box>
  );
}

export function ProportionTrack({ label, amount, value, max, color, dense }) {
  const ratio = max > 0 && value > 0 ? Math.max(value / max, 0.04) : 0;
  return (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 1, mb: 0.375 }}>
        <Typography variant="caption" noWrap sx={hubEyebrowSx}>
          {label}
        </Typography>
        <Typography variant="caption" noWrap sx={{ ...hubSupportAmountSx, mt: 0, color }}>
          {amount}
        </Typography>
      </Box>
      <Box
        sx={{
          height: dense ? 6 : 8,
          borderRadius: 99,
          bgcolor: 'action.hover',
          overflow: 'hidden',
        }}
      >
        <Box
          sx={{
            width: `${ratio * 100}%`,
            height: '100%',
            bgcolor: color,
            borderRadius: 99,
          }}
        />
      </Box>
    </Box>
  );
}

const ICONO_BLOQUE = {
  cuenta: AccountBalanceWalletOutlined,
  dolares: AttachMoneyRounded,
  inversiones: TrendingUpRounded,
  credito: CreditCardRounded,
  prestamos: RequestQuoteOutlined,
  flujo: SwapVertRounded,
  ingresos: SouthRounded,
  egresos: NorthRounded,
};

/**
 * Tarjeta de la cuenta Mercado Pago. En el hub: lista con saldos al cierre, deuda y movimiento
 * del período. En la página: flujo neto del período.
 * `compact` entra en la tarjeta del hub. `page` va arriba del listado de movimientos.
 */
export default function TransaccionesFlujoVisual({
  density = 'page',
  cuentaId,
  preset = DEFAULT_PERIOD_PRESET,
  onPresetChange,
}) {
  const theme = useTheme();
  const { showValues } = useValuesVisibility();
  const { dense, activePreset, changePreset, showPeriodControl } = useSectionPeriod({
    density,
    preset,
    onPresetChange,
  });
  const [monedaElegida, setMonedaElegida] = useState(null);
  const range = getPeriodRange(activePreset);
  const span = formatPeriodSpan(range.fechaInicio, range.fechaFin);

  // Hoy solo hay conexión con Mercado Pago: la tarjeta lleva el nombre de esa cuenta,
  // así que flujo y saldos se acotan a ella para que rótulo y números coincidan.
  const { cuenta: cuentaMostrada, nombre: cuentaNombre, hubNombre } = useCuentaMostrada(cuentaId);
  const scopeCuentaId = cuentaId || cuentaMostrada?.id || cuentaMostrada?._id || undefined;
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const branchId = resolveFinanzasBranch(pathname);
  const transaccionesPath = scopeCuentaId
    ? transaccionesCuentaFilterPath(scopeCuentaId, branchId)
    : getTransaccionesPath(branchId);

  const { stats, loading, error, periodLabel, refetch } = useTransaccionesPeriodStats({
    preset: activePreset,
    cuentaId: scopeCuentaId,
  });

  useEffect(() => {
    const onRefresh = () => refetch();
    window.addEventListener('transaccionesRefreshed', onRefresh);
    return () => window.removeEventListener('transaccionesRefreshed', onRefresh);
  }, [refetch]);

  const monedas = stats.porMoneda;
  const activa = monedas.find((moneda) => moneda.monedaId === monedaElegida) || monedas[0] || EMPTY_MONEDA;
  const simbolo = activa.simbolo || '$';
  const accent = activa.color || '#4CAF50';
  const expense = theme.palette.error.main;
  const extras = monedas.length - 1;

  const { saldos, loading: saldosLoading, error: saldosError } = useSaldosCuenta({
    enabled: dense,
    cuentaId: scopeCuentaId,
    preset: activePreset,
  });
  // Positivo: el color que el usuario eligió para esa moneda. Negativo: rojo. Cero: texto normal.
  const { data: monedasData } = useAPI('/api/monedas', { enableCache: true, cacheDuration: 60000 });
  const monedasDocs = monedasData?.docs ?? (Array.isArray(monedasData) ? monedasData : []);
  const pesosColor = monedasDocs.find((m) => saldos?.monedaId && String(m._id || m.id) === saldos.monedaId)?.color || accent;
  const usdColor = monedasDocs.find((m) => m.codigo === 'USD')?.color || DEFAULT_USD_COLOR;
  const saldoColor = (valor, positivo) => {
    if (valor < 0) return expense;
    return valor > 0 ? positivo : undefined;
  };
  // Los bloques dependen del tipo de la cuenta que describen los saldos (ver tiposCuentaSaldos).
  const destinos = {
    transacciones: transaccionesPath,
    dolares: dolaresCuentaPath(scopeCuentaId),
    creditos: creditosCuentaPath(scopeCuentaId),
    reservado: inversionesVistaPath('reserve', scopeCuentaId),
    invertido: inversionesVistaPath('invest', scopeCuentaId),
    rendimientos: inversionesVistaPath('yield', scopeCuentaId),
  };
  const [prestamoEditado, setPrestamoEditado] = useState(null);
  // Lo que se debe primero; los ya pagados quedan al final con el interés que costaron.
  const detallePrestamos = (lista = []) => [...lista]
    .sort((a, b) => (b.pendiente > 0) - (a.pendiente > 0) || new Date(b.fecha) - new Date(a.fecha))
    .map((p) => {
      const abierto = p.pendiente > 0;
      const capital = formatMonto(p.capital, simbolo, showValues);
      return {
        id: p.id,
        label: tituloPrestamo(p),
        amount: abierto ? formatMonto(-p.pendiente, simbolo, showValues) : 'Pagado',
        color: abierto ? expense : 'text.secondary',
        note: p.interes == null ? `${capital} + interés sin cargar` : `${capital} + ${formatMonto(p.interes, simbolo, showValues)} interés`,
        progress: abierto ? (p.pagado / (p.total ?? p.capital)) * 100 : null,
        onEdit: abierto ? () => setPrestamoEditado(p) : null,
        editLabel: 'Cargar total a devolver',
      };
    });
  const vistaCarga = dense
    ? vistaDeCarga(saldos, { hoy: new Date().toLocaleDateString('en-CA'), showValues })
    : null;
  // Con el historial a medias los saldos no son ciertos: se muestra el avance en su lugar.
  const cargando = vistaCarga === 'cargando';
  let saldosItems = [];
  // Saldos que no pueden ser menores a cero: se pintan en ámbar y se explican en las aclaraciones.
  const negativos = [];
  if (cargando) {
    saldosItems = [];
  } else if (saldos?.multimoneda) {
    // Multimoneda: un saldo por moneda con su propio símbolo y color; nunca se suman entre sí.
    saldosItems = getItemsMultimoneda(saldos, monedasDocs).map((item) => ({
      id: item.id,
      label: item.label,
      amount: formatMonto(item.valor, item.simbolo, showValues),
      color: saldoColor(item.valor, item.color || accent),
      onClick: () => navigate(destinos.transacciones),
    }));
  } else if (saldos) {
    const secciones = {
      [SECCION_SALDOS]: formatSaldosCorte(range.fechaFin),
      [SECCION_DEUDA]: 'A pagar',
      [SECCION_PERIODO]: `En el período · ${span}`,
    };
    // El flujo sale de las estadísticas del período; el resto, de los saldos. Hasta que
    // cargue (o si falla) su renglón no aparece, para no mostrar un cero falso.
    const valores = { ...saldos, flujo: loading || error ? null : activa.balance };
    const conSigno = (valor) => `${showValues && valor > 0 ? '+' : ''}${formatMonto(valor, simbolo, showValues)}`;
    const visible = (bloque) => (bloque.hijos
      ? bloque.hijos.some(visible)
      : valores[bloque.campo] != null && !(bloque.ocultarCero && !Math.round(valores[bloque.campo])));
    const renglon = (bloque) => {
      if (bloque.hijos) {
        const hijos = bloque.hijos.filter(visible);
        const items = hijos.map(renglon);
        const total = hijos.reduce((acc, hijo) => acc + (hijo.ganado ? 0 : valores[hijo.campo]), 0);
        const ganancia = valores[bloque.ganancia];
        const Icono = ICONO_BLOQUE[bloque.id];
        return {
          id: bloque.id,
          label: bloque.label,
          icon: Icono ? <Icono /> : null,
          section: secciones[bloque.seccion],
          amount: formatMonto(total, simbolo, showValues),
          color: items.some((item) => item.color === theme.palette.warning.main)
            ? theme.palette.warning.main
            : saldoColor(Math.round(total), pesosColor),
          gain: Math.round(ganancia || 0) ? conSigno(ganancia) : null,
          gainLabel: 'Ganado en el período',
          items,
        };
      }
      const valor = valores[bloque.campo];
      // Redondeado como se ve en pantalla: −0,30 no es un saldo negativo.
      const noCuadra = Boolean(bloque.sinNegativo) && Math.round(valor) < 0;
      const Icono = ICONO_BLOQUE[bloque.id];
      if (noCuadra) negativos.push(bloque.label);
      return {
        id: bloque.id,
        label: bloque.label,
        icon: Icono ? <Icono /> : null,
        section: secciones[bloque.seccion],
        amount: bloque.usd
          ? formatUsdMonto(valor, showValues)
          : (bloque.ganado ? conSigno : (v) => formatMonto(v, simbolo, showValues))(valor),
        color: noCuadra ? theme.palette.warning.main : saldoColor(valor, bloque.usd ? usdColor : pesosColor),
        ...(bloque.detalle
          ? { details: detallePrestamos(saldos[bloque.detalle]) }
          : { onClick: () => navigate(destinos[bloque.destino]) }),
      };
    };
    saldosItems = getBloquesSaldos(saldos.tipo).filter(visible).map(renglon);
  }

  // Al lado del nombre de la cuenta se lee como "cuánto tengo": en el hub va el saldo en pesos.
  // El flujo del período es el titular solo en la página de movimientos.
  const heroHub = saldos && !saldos.multimoneda ? saldos.dineroEnCuenta : null;
  const heroValor = dense ? heroHub : activa.balance;

  const body = (
    <HubAccountBlock
      cuenta={dense ? hubNombre : cuentaNombre}
      amount={heroValor == null || cargando ? null : formatMonto(heroValor, simbolo, showValues)}
      isNegative={!cargando && heroValor < 0}
      caption="Flujo neto del período"
      dense={dense}
      loading={dense ? saldosLoading : loading}
      error={Boolean(dense ? saldosError : error)}
      breakdownItems={saldosItems}
      breakdownLoading={saldosLoading}
      breakdownError={Boolean(saldosError)}
      showDivider={dense}
      status={vistaCarga ? (
        vistaCarga === 'control'
          ? <ControlMercadoPago control={saldos.control} formatear={(valor) => formatMonto(valor, simbolo, showValues)} />
          : (
            <CargaMercadoPago
              vista={vistaCarga}
              saldos={saldos}
              formatear={(valor) => formatMonto(valor, simbolo, showValues)}
            />
          )
      ) : null}
      notice={cargando ? null : (
        <AvisoSalidasCbu
          alDia={textoAlDia(saldos?.control)}
          negativos={negativos}
          fuente={saldos ? formatSaldoFuente(saldos.dineroEnCuentaFuente, saldos.dineroEnCuentaActualizadoEn, range.fechaFin) : null}
          pesosPorDolares={saldos?.pesosPorDolaresPeriodo}
          cobertura={saldos?.cobertura}
          simbolo={simbolo}
          showValues={showValues}
        />
      )}
    />
  );

  return (
    <Box
      component="section"
      aria-label={`Flujo de ${periodLabel}`}
      sx={dense ? undefined : finanzasPageSummarySectionSx}
    >
      {!dense ? (
        <FinanzasPagePeriodHeader
          title="Movimientos"
          subtitle={cuentaId ? cuentaNombre : null}
          preset={activePreset}
          onChange={changePreset}
          span={span}
          modes={FLUJO_PERIOD_MODES}
          cuentaId={scopeCuentaId}
          extra={!loading && !error ? (
            <MonedaControl monedas={monedas} activaId={activa.monedaId} onChange={setMonedaElegida} />
          ) : null}
        />
      ) : (showPeriodControl || extras > 0) && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.375, mb: 1 }}>
          <Box
            sx={{
              display: 'flex',
              flexDirection: 'row',
              flexWrap: 'nowrap',
              alignItems: 'flex-start',
              justifyContent: showPeriodControl ? 'flex-start' : 'flex-end',
              gap: 1,
              minHeight: 28,
              width: '100%',
            }}
          >
            {showPeriodControl && (
              <Box sx={{ flex: '1 1 auto', minWidth: 0 }}>
                <PeriodControl
                  preset={activePreset}
                  onChange={changePreset}
                  modes={FLUJO_PERIOD_MODES}
                  cuentaId={scopeCuentaId}
                />
              </Box>
            )}
            {extras > 0 && (
              <Typography
                variant="caption"
                sx={{ ...hubEyebrowSx, mb: 0, flex: '0 0 auto', whiteSpace: 'nowrap' }}
              >
                {activa.codigo} +{extras}
              </Typography>
            )}
          </Box>
        </Box>
      )}
      {body}
      {prestamoEditado && (
        <PrestamoTotalDialog
          prestamo={prestamoEditado}
          titulo={tituloPrestamo(prestamoEditado)}
          simbolo={simbolo}
          formatear={(valor) => formatMonto(valor, simbolo, showValues)}
          onClose={() => setPrestamoEditado(null)}
        />
      )}
    </Box>
  );
}
