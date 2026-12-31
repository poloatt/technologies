import { useId, useState } from 'react';
import { Box, Skeleton, useTheme } from '@mui/material';
import HubBalanceRow from './HubBalanceRow.jsx';
import HubBalanceList from './HubBalanceList.jsx';
import HubBalanceLead from './HubBalanceLead.jsx';
import { collapseInlineToggleSx } from '@shared/styles/collapseSectionStyles.js';

/**
 * Definición visual única para cualquier cuenta en el Hub (estilo MERCADOPAGO POLOATTA):
 *  - En modo `dense` (hub):
 *    - Subsección liviana sin caja anidada ni barra tintada (usa `collapseInlineToggleSx`
 *      y tipografía eyebrow de `@shared` para no competir con `HubSectionHeader`).
 *    - `HubBalanceList` debajo: un saldo por renglón, agrupados por `section`.
 *    - `amount` se ve solo con la cuenta cerrada; abierta, el mismo dato está en la lista.
 *    - `notice`: aclaraciones de la cuenta, entre el nombre y la lista; solo con el bloque abierto.
 *    - `status`: estado de la cuenta debajo del nombre; se ve también con el bloque cerrado.
 *  - En modo página (`dense={false}`):
 *    - `HubBalanceLead` centrado (mismo componente único de flujo neto que en el hub).
 */
export default function HubAccountBlock({
  cuenta,
  amount,
  isNegative = false,
  caption,
  dense = true,
  loading = false,
  error = false,
  breakdownItems = [],
  breakdownLoading = false,
  breakdownError = false,
  defaultExpanded = false,
  showDivider = false,
  showHero = true,
  notice = null,
  status = null,
}) {
  const theme = useTheme();
  const [expanded, setExpanded] = useState(defaultExpanded);
  const breakdownId = `account-saldos-${useId().replace(/:/g, '')}`;

  let heroAmount;
  if (loading) {
    heroAmount = (
      <Skeleton
        component="span"
        width={dense ? 96 : 140}
        sx={{ display: 'inline-block' }}
      />
    );
  } else if (error) {
    heroAmount = '—';
  } else {
    heroAmount = amount;
  }

  const heroColor = !loading && !error && isNegative ? theme.palette.error.main : undefined;

  if (!dense && showHero) {
    return (
      <HubBalanceLead
        amount={amount}
        label={caption}
        color={heroColor}
        dense={false}
        loading={loading}
        error={error}
      />
    );
  }

  return (
    <Box
      sx={{
        position: 'relative',
        pb: showDivider ? 1 : 0,
        mb: showDivider ? 0.75 : 0,
        borderBottom: showDivider ? '1px solid' : 'none',
        borderColor: 'divider',
      }}
    >
      <HubBalanceRow
        cuenta={cuenta}
        amount={!expanded && showHero && (loading || error || amount != null) ? heroAmount : null}
        color={heroColor}
        dense
        expanded={expanded}
        onToggle={() => setExpanded((prev) => !prev)}
        controlsId={breakdownId}
        sx={{
          ...collapseInlineToggleSx,
          width: '100%',
          mx: 0,
          px: 0.25,
          py: 0.5,
          minHeight: 28,
          justifyContent: 'space-between',
        }}
      />
      {status}
      {expanded ? notice : null}
      <HubBalanceList
        id={breakdownId}
        open={expanded}
        items={breakdownItems}
        loading={breakdownLoading}
        error={breakdownError}
      />
    </Box>
  );
}
