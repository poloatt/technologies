import { Box, Chip, Typography } from '@mui/material';
import { CollapseSectionLabel } from '@shared/components/collapse';
import { HUB_SECTION } from '@shared/styles/hubSectionStyles';
import { FONT_SIZE } from '@shared/tipografia/index.js';

/**
 * Contenedor único de grupo de cuentas en el listado (/cuentas y setup popup).
 * Usa la sección compartida de Foco; las filas van de borde a borde.
 */
export function AccountListGroup({ title, rightContent, children }) {
  return (
    <CollapseSectionLabel
      title={title}
      headerTrailing={rightContent}
      shellSx={{ mb: 0 }}
      contentSx={{ px: 0, py: 0 }}
    >
      {children}
    </CollapseSectionLabel>
  );
}

/**
 * Fila única de cuenta dentro de `AccountListGroup`.
 * Soporta tanto cuentas monomoneda (1 monto) como multimoneda (múltiples montos
 * con sus símbolos y colores respectivos) con la misma estética visual.
 */
export function AccountListRow({
  id,
  icon,
  nombre,
  tipoLabel,
  tipoWarning = false,
  selected = false,
  onClick,
  balances = [],
  actions = null,
}) {
  return (
    <Box
      id={id}
      onClick={onClick}
      sx={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 1,
        px: HUB_SECTION.headerPx,
        py: 1,
        borderBottom: 1,
        borderColor: 'divider',
        cursor: onClick ? 'pointer' : 'default',
        bgcolor: selected ? 'action.selected' : 'transparent',
        '&:last-child': { borderBottom: 0 },
        '&:hover': onClick
          ? { bgcolor: selected ? 'action.selected' : 'action.hover' }
          : undefined,
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flex: 1, minWidth: 0 }}>
        {icon}
        <Typography variant="body2" noWrap>
          {nombre}
        </Typography>
        {tipoLabel && (
          <Chip
            label={tipoLabel}
            size="small"
            variant="outlined"
            color={tipoWarning ? 'warning' : 'default'}
            sx={{
              height: 20,
              flexShrink: 0,
              '& .MuiChip-label': { px: 1, fontSize: FONT_SIZE.xs },
            }}
          />
        )}
      </Box>

      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1.25,
          flexShrink: 0,
          flexWrap: 'wrap',
          justifyContent: 'flex-end',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {balances.map((item) => (
          <Typography
            key={item.id}
            variant="body2"
            title={item.title || undefined}
            sx={{
              color: item.color || 'text.primary',
              fontWeight: 500,
              whiteSpace: 'nowrap',
            }}
          >
            {item.formatted}
          </Typography>
        ))}
        {actions}
      </Box>
    </Box>
  );
}
