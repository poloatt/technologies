import { useState } from 'react';
import { EditOutlined, ExpandMoreRounded } from '@mui/icons-material';
import { Box, Collapse, IconButton, LinearProgress, Skeleton, Typography } from '@mui/material';
import { hubEyebrowSx, hubNumericSx, FONT_SIZE, FONT_WEIGHT } from '@shared/tipografia/index.js';

/** Renglón que agrupa otros renglones (p. ej. inversiones: reservado e invertido). */
function GroupRow({ item }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Row item={{ ...item, onClick: () => setOpen((v) => !v), expanded: open }} />
      <Collapse in={open} timeout={180} unmountOnExit>
        <Box role="group" aria-label={item.label} sx={{ pl: 3.75 }}>
          {item.items.map((child) => <Row key={child.id} item={child} nested />)}
        </Box>
      </Collapse>
    </>
  );
}

/** Renglón que despliega su lista en el lugar (p. ej. cada préstamo con su avance). */
function ExpandableRow({ item }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Row item={{ ...item, onClick: () => setOpen((v) => !v), expanded: open }} />
      <Collapse in={open} timeout={180} unmountOnExit>
        <Box role="list" aria-label={item.label} sx={{ pl: 3.75, pb: 0.5 }}>
          {item.details.map((detail) => (
            <Box key={detail.id} role="listitem" sx={{ px: 0.5, py: 0.5 }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
                <Typography component="span" sx={{ fontSize: FONT_SIZE.sm, color: 'text.secondary' }}>{detail.label}</Typography>
                <Typography component="span" noWrap sx={{ ...hubNumericSx, fontSize: FONT_SIZE.sm, color: detail.color }}>{detail.amount}</Typography>
              </Box>
              {detail.note && (
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minHeight: 24 }}>
                  <Typography component="span" sx={{ ...hubNumericSx, fontSize: FONT_SIZE.xs, color: 'text.secondary' }}>{detail.note}</Typography>
                  {detail.onEdit && (
                    <IconButton size="small" onClick={detail.onEdit} aria-label={`${detail.editLabel || 'Editar'}: ${detail.label}`} title={detail.editLabel} sx={{ borderRadius: 0, p: 0.5, color: 'text.secondary' }}>
                      <EditOutlined sx={{ fontSize: 14 }} />
                    </IconButton>
                  )}
                </Box>
              )}
              {detail.progress != null && (
                <LinearProgress
                  variant="determinate"
                  value={detail.progress}
                  aria-label={`Pagado de ${detail.label}`}
                  sx={{ mt: 0.5, height: 3, bgcolor: 'divider', '& .MuiLinearProgress-bar': { bgcolor: 'text.secondary' } }}
                />
              )}
            </Box>
          ))}
        </Box>
      </Collapse>
    </>
  );
}

function Row({ item, nested = false }) {
  const clickable = typeof item.onClick === 'function';
  return (
    <Box
      component={clickable ? 'button' : 'div'}
      type={clickable ? 'button' : undefined}
      onClick={item.onClick}
      aria-expanded={item.expanded}
      title={item.title || undefined}
      sx={{
        appearance: 'none',
        font: 'inherit',
        color: 'inherit',
        bgcolor: 'transparent',
        border: 0,
        borderRadius: 0,
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        gap: 1.25,
        minHeight: 36,
        px: 0.5,
        py: 0.5,
        textAlign: 'left',
        cursor: clickable ? 'pointer' : 'default',
        transition: 'background-color 120ms ease',
        ...(clickable && {
          '&:hover': { bgcolor: 'action.hover' },
          '&:focus-visible': { outline: '1px solid', outlineColor: 'text.secondary', outlineOffset: -1 },
        }),
      }}
    >
      {item.icon && (
        <Box
          aria-hidden
          sx={{ flex: '0 0 auto', width: 20, display: 'inline-flex', justifyContent: 'center', color: 'text.secondary', '& svg': { fontSize: 18 } }}
        >
          {item.icon}
        </Box>
      )}
      <Typography component="span" noWrap sx={{ flex: '1 1 auto', minWidth: 0, fontSize: nested ? FONT_SIZE.sm : FONT_SIZE.md, color: nested ? 'text.secondary' : 'text.primary' }}>
        {item.label}
        {item.expanded != null && (
          <ExpandMoreRounded aria-hidden sx={{ ml: 0.5, fontSize: 16, verticalAlign: 'middle', color: 'text.secondary', transition: 'transform 120ms ease', transform: item.expanded ? 'rotate(180deg)' : 'none' }} />
        )}
      </Typography>
      {item.gain && !item.expanded && (
        <Typography
          component="span"
          noWrap
          title={item.gainLabel}
          aria-label={item.gainLabel ? `${item.gainLabel}: ${item.gain}` : undefined}
          sx={{ ...hubNumericSx, flex: '0 0 auto', fontSize: FONT_SIZE.xs, color: 'text.secondary' }}
        >
          {item.gain}
        </Typography>
      )}
      <Typography
        component="span"
        noWrap
        sx={{
          ...hubNumericSx,
          flex: '0 0 auto',
          fontSize: nested ? FONT_SIZE.sm : FONT_SIZE.md,
          fontWeight: FONT_WEIGHT.semibold,
          lineHeight: 1.25,
          textAlign: 'right',
          color: item.color || 'text.primary',
        }}
      >
        {item.amount}
      </Typography>
    </Box>
  );
}

/**
 * Desglose de una cuenta para leer de un vistazo: ícono, nombre corto y monto a la derecha.
 * items: [{ id, icon, label, amount, color, onClick, title, section, details, items, gain, gainLabel }].
 * `items` agrupa renglones y `gain` anticipa, con el grupo cerrado, lo ganado. `details`
 * ([{ id, label, amount, color, note, progress, onEdit, editLabel }]) despliega una lista en vez de usar onClick. `section` no se escribe:
 * separa los grupos con una línea y los nombra para lectores de pantalla.
 */
export default function HubBalanceList({ id, open, items = [], loading = false, error = false, sx }) {
  const sections = [];
  for (const item of items) {
    const title = item.section || null;
    const last = sections[sections.length - 1];
    if (last && last.title === title) last.items.push(item);
    else sections.push({ title, items: [item] });
  }

  return (
    <Collapse in={open} timeout={180} unmountOnExit>
      <Box id={id} role="group" aria-label="Saldos de la cuenta" sx={{ pt: 0.5, pb: 0.5, ...sx }}>
        {loading && items.length === 0 && [0, 1, 2].map((index) => (
          <Skeleton key={index} height={32} sx={{ borderRadius: 0 }} />
        ))}
        {error && items.length === 0 && (
          <Typography sx={{ ...hubEyebrowSx, textTransform: 'none' }}>
            No se pudieron cargar los saldos
          </Typography>
        )}
        {sections.map((section, index) => (
          <Box
            key={section.title || section.items[0].id}
            role={section.title ? 'group' : undefined}
            aria-label={section.title || undefined}
            sx={index > 0 ? { mt: 0.75, pt: 0.75, borderTop: '1px solid', borderColor: 'divider' } : undefined}
          >
            {section.items.map((item) => {
              if (item.items?.length) return <GroupRow key={item.id} item={item} />;
              if (item.details?.length) return <ExpandableRow key={item.id} item={item} />;
              return <Row key={item.id} item={item} />;
            })}
          </Box>
        ))}
      </Box>
    </Collapse>
  );
}
