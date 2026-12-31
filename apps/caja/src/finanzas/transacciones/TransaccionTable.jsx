import React, { useState } from 'react';
import {
  Box,
  Chip,
  Divider,
  IconButton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableRow,
  Tooltip,
  Typography,
} from '@mui/material';
import { useResponsive } from '@shared/hooks';
import { ListRow } from '@shared/components/common';
import {
  getTaskRowScheduleSx,
  getTaskRowSx,
  getTaskRowTitleSx,
  getTaskSurfaceTokens,
} from '@shared/styles/taskListStyles';
import { formatFinanzasMonto, formatFinanzasMontoCompact } from '../formatFinanzasMonto.js';
import {
  buildTransactionListMeta,
  formatMpTransactionTitle,
  formatPaymentMethodLabel,
  getComisionesTotal,
  getCounterparty,
  getOrigenMetadata,
  hasNetoDistinct,
  isMpInternalAccountMovement,
  isNeutralLedgerRow,
  isYieldLedgerRow,
  ledgerCompactLabel,
  neutralLedgerCaption,
  neutralLedgerOrigin,
  formatMpInternalReserveTitle,
  mapearTipoTransaccionMpDisplay,
} from '../conexiones/mpDisplayUtils.js';
import { getEstadoColor, getStatusIconComponent } from '@shared/components/common/StatusSystem';
import { dolarSignedAmount } from './ledgerKindFilters';
import TransaccionCategoriaInline from './TransaccionCategoriaInline';
import {
  EditOutlined as EditIcon,
  DeleteOutlined as DeleteIcon,
  CheckCircleOutline as CheckCircleOutlineIcon,
  PendingOutlined as PendingOutlinedIcon,
  AccountBalanceOutlined as AccountIcon,
  PersonOutline as PersonIcon,
  SouthWestRounded,
  NorthEastRounded,
  SwapHorizRounded,
} from '@mui/icons-material';
import { FONT_SIZE } from '@shared/tipografia';

function DetailRow({ label, value, icon = null }) {
  if (value == null || value === '') return null;
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 1.5,
        minHeight: 28,
      }}
    >
      <Typography
        variant="caption"
        sx={{
          color: 'text.secondary',
          display: 'flex',
          alignItems: 'center',
          gap: 0.5,
          flexShrink: 0,
        }}
      >
        {icon}
        {label}
      </Typography>
      <Box
        sx={{
          fontSize: FONT_SIZE.md,
          color: 'text.primary',
          textAlign: 'right',
          fontWeight: 500,
          lineHeight: 1.3,
        }}
      >
        {value}
      </Box>
    </Box>
  );
}

/** Un registro sin `origen.tipo` (legacy) cuenta como manual. */
function esRegistroManual(transaccion) {
  const tipo = transaccion?.origen?.tipo;
  return !tipo || tipo === 'MANUAL';
}

function positionSign(kind, tipo) {
  if (kind === 'RESERVE_LOCK' || kind === 'INVESTMENT_IN' || kind === 'FX_SELL' || kind === 'USD_IN') return '+';
  // Un rescate de reserva puede entrar a la cuenta (INGRESO): el signo depende del tipo.
  if (kind === 'RESERVE_RELEASE') return tipo === 'INGRESO' ? '+' : '−';
  if (kind === 'INVESTMENT_OUT' || kind === 'FX_BUY' || kind === 'USD_OUT' || kind === 'USD_PAYMENT') return '−';
  return tipo === 'EGRESO' ? '−' : '+';
}

function formatUsdList(monto, showValues) {
  if (!showValues) return 'U$D ••••';
  const n = Number(monto) || 0;
  const body = Math.abs(n).toLocaleString('es-AR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (n < 0) return `−U$D ${body}`;
  if (n > 0) return `+U$D ${body}`;
  return `U$D ${body}`;
}

const TransaccionTable = ({
  transacciones,
  onEdit,
  onDelete,
  onChangeEstado,
  showValues = true,
  variant = 'default',
  inColor,
}) => {
  const [expandedRow, setExpandedRow] = useState(null);
  const { isMobile, theme } = useResponsive();
  const { surfaceBg, hoverBg, layoutDividerColor } = getTaskSurfaceTokens(theme);
  const ledgerRows = variant === 'ledger';

  const handleRowClick = (id) => {
    setExpandedRow(expandedRow === id ? null : id);
  };

  const getMontoColor = (transaccion) => (
    transaccion.tipo === 'INGRESO'
      ? (transaccion.cuenta?.moneda?.color || 'success.main')
      : 'error.main'
  );

  const formatMonto = (monto, compact = true) => {
    if (!showValues) return '****';
    const simbolo = '';
    return compact
      ? formatFinanzasMontoCompact(monto, { simbolo })
      : formatFinanzasMonto(monto, { simbolo });
  };

  const formatFechaCorta = (fecha) => {
    const date = new Date(fecha);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString('es-AR', { day: 'numeric', month: 'short' });
  };

  const formatFechaFull = (fecha) => {
    const date = new Date(fecha);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleString('es-AR', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const formatEstado = (estado) => {
    if (!estado) return '—';
    let normalized = estado;
    if (estado === 'PAGADO') normalized = 'COMPLETADA';
    if (estado === 'CANCELADO') normalized = 'CANCELADA';
    return normalized.charAt(0) + normalized.slice(1).toLowerCase();
  };

  const getEstadoIcon = (estado) => {
    let estadoNormalizado = estado;
    if (estado === 'PAGADO') estadoNormalizado = 'COMPLETADA';
    if (estado === 'CANCELADO') estadoNormalizado = 'CANCELADA';
    const color = getEstadoColor(estadoNormalizado, 'TRANSACCION');
    const iconElement = getStatusIconComponent(estadoNormalizado, 'TRANSACCION');
    return React.cloneElement(iconElement, { sx: { fontSize: 16, color } });
  };

  const getRowIcon = (transaccion, { internal = false } = {}) => {
    const iconSx = { flexShrink: 0 };
    if (internal) return <SwapHorizRounded sx={{ ...iconSx, color: 'text.disabled' }} />;
    return transaccion.tipo === 'INGRESO'
      ? <SouthWestRounded titleAccess="Ingreso" sx={{ ...iconSx, color: 'success.main' }} />
      : <NorthEastRounded titleAccess="Egreso" sx={{ ...iconSx, color: 'text.secondary' }} />;
  };

  const simbolo = (t) => t.cuenta?.moneda?.simbolo || '$';

  return (
    <TableContainer sx={{ width: '100%', overflow: 'hidden' }}>
      <Table size="small" sx={{ width: '100%' }}>
        <TableBody>
          {transacciones.map((transaccion) => {
            const rowId = transaccion.id || transaccion._id;
            const expanded = expandedRow === rowId;
            const ledgerMove = ledgerRows || isNeutralLedgerRow(transaccion);
            const yieldRow = isYieldLedgerRow(transaccion);
            const internal = ledgerMove || isMpInternalAccountMovement(transaccion);
            const meta = getOrigenMetadata(transaccion.origen);
            const amountSign = ledgerRows
              ? positionSign(meta.movementKind, transaccion.tipo)
              : (transaccion.tipo === 'EGRESO' ? '−' : '+');
            const dolarNeto = ledgerRows ? dolarSignedAmount(transaccion) : null;
            const dolarColor = dolarNeto == null
              ? null
              : (dolarNeto < 0 ? 'error.main' : (inColor || 'text.primary'));
            const titled = formatMpTransactionTitle(
              transaccion.descripcion,
              transaccion.origen
            );
            const compactLabel = ledgerCompactLabel(transaccion);
            const title = compactLabel
              ? compactLabel
              : ledgerMove
                ? titled
                : internal
                  ? formatMpInternalReserveTitle(transaccion)
                  : titled;
            const counterparty = internal ? null : getCounterparty(transaccion);
            const metaLine = buildTransactionListMeta(transaccion, {
              includeDate: false,
            });
            const comisionesTotal = getComisionesTotal(transaccion);
            const showNeto = !internal && hasNetoDistinct(transaccion);
            const methodLabel = formatPaymentMethodLabel(
              meta.paymentMethod,
              meta.paymentMethodId
            );
            const typeLabel = mapearTipoTransaccionMpDisplay(meta.transactionType);
            const origenLabel = internal
              ? neutralLedgerOrigin(transaccion)
              : transaccion.origen?.tipo === 'MERCADOPAGO_MOVIMIENTO'
                ? 'Movimiento de wallet'
                : transaccion.origen?.tipo === 'MERCADOPAGO_PAGO'
                  ? 'Pago Mercado Pago'
                  : null;

            const cancelada = transaccion.estado === 'CANCELADA' || transaccion.estado === 'CANCELADO';
            // Reservas, aportes y otros pasos internos: no son plata que entra o sale.
            const muted = internal && !yieldRow && dolarNeto == null;
            const montoColor = cancelada
              ? 'text.disabled'
              : (dolarColor || (muted ? 'text.disabled' : getMontoColor(transaccion)));
            const rowMeta = [
              cancelada && 'Cancelada',
              transaccion.estado === 'PENDIENTE' && 'Pendiente',
              !compactLabel && metaLine,
            ].filter(Boolean).join(' · ');

            return (
              <React.Fragment key={rowId}>
                <ListRow
                  isMobile={isMobile}
                  trailingWidth="1%"
                  onClick={() => handleRowClick(rowId)}
                  sx={{
                    ...getTaskRowSx({
                      theme, isMobile, surfaceBg, hoverBg, layoutDividerColor,
                    }),
                    ...(expanded ? { bgcolor: hoverBg } : null),
                  }}
                  leading={getRowIcon(transaccion, { internal })}
                  trailing={(
                    <Box sx={{ display: 'flex', alignItems: 'baseline', justifyContent: 'flex-end', gap: 1 }}>
                      <Typography component="span" sx={getTaskRowScheduleSx(isMobile)}>
                        {formatFechaCorta(transaccion.fecha)}
                      </Typography>
                      <Typography
                        component="span"
                        sx={{
                          ...getTaskRowTitleSx(isMobile, false, cancelada),
                          flexShrink: 0,
                          minWidth: isMobile ? 72 : 96,
                          fontWeight: muted ? 400 : 600,
                          fontVariantNumeric: 'tabular-nums',
                          color: montoColor,
                        }}
                      >
                        {dolarNeto == null
                          ? `${amountSign}${simbolo(transaccion)} ${formatMonto(transaccion.monto)}`
                          : formatUsdList(dolarNeto, showValues)}
                      </Typography>
                    </Box>
                  )}
                >
                  <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, minWidth: 0 }}>
                    <Typography
                      component="span"
                      sx={{
                        ...getTaskRowTitleSx(isMobile, false, cancelada),
                        ...(muted && !cancelada ? { color: 'text.secondary' } : null),
                      }}
                    >
                      {title}
                    </Typography>
                    {/* El detalle cede el ancho antes que el título */}
                    {rowMeta && (
                      <Typography
                        component="span"
                        sx={{
                          ...getTaskRowScheduleSx(isMobile, cancelada),
                          flex: '0 999 auto',
                          minWidth: 0,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {rowMeta}
                      </Typography>
                    )}
                  </Box>
                </ListRow>

                {expanded && (
                <TableRow>
                  <TableCell colSpan={2} sx={{ p: 0, borderBottom: 'none' }}>
                      <Box
                        sx={{
                          mx: 1.5,
                          mb: 1.25,
                          mt: 0.25,
                          px: 1.5,
                          py: 1.25,
                          borderRadius: 1.5,
                          border: '1px solid',
                          borderColor: 'divider',
                          bgcolor: internal ? 'action.hover' : 'background.paper',
                        }}
                      >
                        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
                          {internal && (
                            <Typography
                              variant="caption"
                              sx={{
                                color: 'text.secondary',
                                lineHeight: 1.35,
                                mb: 0.25,
                              }}
                            >
                              {neutralLedgerCaption(transaccion)}
                            </Typography>
                          )}
                          <DetailRow label="Fecha" value={formatFechaFull(transaccion.fecha)} />
                          {!internal && (
                            <DetailRow
                              label="Estado"
                              value={
                                <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
                                  {getEstadoIcon(transaccion.estado)}
                                  {formatEstado(transaccion.estado)}
                                </Box>
                              }
                            />
                          )}
                          {transaccion.cuenta?.nombre && (
                            <DetailRow
                              label="Cuenta"
                              icon={<AccountIcon sx={{ fontSize: 14 }} />}
                              value={transaccion.cuenta.nombre}
                            />
                          )}
                          {!internal && (
                            <TransaccionCategoriaInline transaccion={transaccion} />
                          )}
                          {!internal && transaccion.contacto?.nombre && (
                            <DetailRow
                              label="Contacto"
                              icon={<PersonIcon sx={{ fontSize: 14 }} />}
                              value={
                                <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
                                  <span>{transaccion.contacto.nombre}</span>
                                  {!transaccion.contacto.categoriaDefault &&
                                    !transaccion.contacto.categoriaIngreso &&
                                    !transaccion.contacto.categoriaEgreso && (
                                      <Chip
                                        label="Sin categoría"
                                        size="small"
                                        variant="outlined"
                                        color="warning"
                                        sx={{
                                          height: 16,
                                          fontSize: '0.6rem',
                                          borderRadius: 0.5,
                                          '& .MuiChip-label': { px: 0.5 },
                                        }}
                                      />
                                    )}
                                </Box>
                              }
                            />
                          )}
                          {!internal && counterparty?.name && counterparty.name !== transaccion.contacto?.nombre && (
                            <DetailRow
                              label={counterparty.label || 'Contraparte'}
                              value={
                                counterparty.email
                                  ? `${counterparty.name} (${counterparty.email})`
                                  : counterparty.name
                              }
                            />
                          )}
                          {origenLabel && <DetailRow label="Origen" value={origenLabel} />}
                          {!internal && typeLabel && <DetailRow label="Tipo MP" value={typeLabel} />}
                          {!internal && methodLabel && <DetailRow label="Método" value={methodLabel} />}
                          {!internal && meta.description && meta.description !== counterparty?.name && (
                            <DetailRow label="Detalle MP" value={meta.description} />
                          )}
                          {!internal && meta.installments > 1 && (
                            <DetailRow label="Cuotas" value={`${meta.installments}`} />
                          )}

                          {!internal && (showNeto || comisionesTotal > 0) && (
                            <>
                              <Divider sx={{ my: 0.5 }} />
                              <DetailRow
                                label="Monto bruto"
                                value={`${simbolo(transaccion)} ${formatMonto(transaccion.monto, false)}`}
                              />
                              {comisionesTotal > 0 && (
                                <DetailRow
                                  label="Comisiones"
                                  value={`− ${simbolo(transaccion)} ${formatMonto(comisionesTotal, false)}`}
                                />
                              )}
                              {transaccion.comisiones?.mercadopago > 0 && (
                                <DetailRow
                                  label="· Mercado Pago"
                                  value={`${simbolo(transaccion)} ${formatMonto(transaccion.comisiones.mercadopago, false)}`}
                                />
                              )}
                              {transaccion.comisiones?.financieras > 0 && (
                                <DetailRow
                                  label="· Financiación"
                                  value={`${simbolo(transaccion)} ${formatMonto(transaccion.comisiones.financieras, false)}`}
                                />
                              )}
                              {showNeto && (
                                <DetailRow
                                  label="Monto neto"
                                  value={`${simbolo(transaccion)} ${formatMonto(transaccion.montoNeto, false)}`}
                                />
                              )}
                            </>
                          )}
                        </Box>

                        {(() => {
                          // Los movimientos sincronizados (Mercado Pago, bancos) son de solo lectura.
                          const manual = esRegistroManual(transaccion);
                          const pendiente = transaccion.estado === 'PENDIENTE';
                          const puedeCambiarEstado = Boolean(onChangeEstado) && manual
                            && (pendiente || transaccion.estado === 'COMPLETADA' || transaccion.estado === 'PAGADO');
                          return (manual && (onEdit || onDelete)) || puedeCambiarEstado;
                        })() && (
                          <Box
                            sx={{
                              display: 'flex',
                              justifyContent: 'flex-end',
                              gap: 0.5,
                              mt: 1.25,
                              pt: 1,
                              borderTop: '1px solid',
                              borderColor: 'divider',
                            }}
                          >
                            {onChangeEstado && esRegistroManual(transaccion)
                              && (transaccion.estado === 'PENDIENTE' || transaccion.estado === 'COMPLETADA' || transaccion.estado === 'PAGADO')
                              && (
                              <Tooltip
                                title={transaccion.estado === 'PENDIENTE' ? 'Marcar como pagado' : 'Marcar como pendiente'}
                                arrow
                              >
                                <IconButton
                                  size="small"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onChangeEstado(
                                      transaccion,
                                      transaccion.estado === 'PENDIENTE' ? 'COMPLETADA' : 'PENDIENTE',
                                    );
                                  }}
                                  sx={{
                                    color: 'text.secondary',
                                    '&:hover': {
                                      color: 'success.main',
                                      bgcolor: theme.palette.success.main + '14',
                                    },
                                  }}
                                >
                                  {transaccion.estado === 'PENDIENTE'
                                    ? <CheckCircleOutlineIcon sx={{ fontSize: 18 }} />
                                    : <PendingOutlinedIcon sx={{ fontSize: 18 }} />}
                                </IconButton>
                              </Tooltip>
                            )}
                            {onEdit && esRegistroManual(transaccion) && (
                              <Tooltip title="Editar" arrow>
                                <IconButton
                                  size="small"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onEdit(transaccion);
                                  }}
                                  sx={{
                                    color: 'text.secondary',
                                    '&:hover': {
                                      color: 'primary.main',
                                      bgcolor: theme.palette.primary.main + '14',
                                    },
                                  }}
                                >
                                  <EditIcon sx={{ fontSize: 18 }} />
                                </IconButton>
                              </Tooltip>
                            )}
                            {onDelete && esRegistroManual(transaccion) && (
                              <Tooltip title="Eliminar" arrow>
                                <IconButton
                                  size="small"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onDelete(transaccion);
                                  }}
                                  sx={{
                                    color: 'text.secondary',
                                    '&:hover': {
                                      color: 'error.main',
                                      bgcolor: theme.palette.error.main + '14',
                                    },
                                  }}
                                >
                                  <DeleteIcon sx={{ fontSize: 18 }} />
                                </IconButton>
                              </Tooltip>
                            )}
                          </Box>
                        )}
                      </Box>
                  </TableCell>
                </TableRow>
                )}
              </React.Fragment>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
};

export default TransaccionTable;
