import React, { useMemo } from 'react';
import { Box } from '@mui/material';
import { ArrowBack } from '@mui/icons-material';
import { useLocation, useNavigate } from 'react-router-dom';
import { SystemButtons } from '@shared/components/common/SystemButtons';
import { matchCajaSection } from './cajaToolbarPaths.js';
import { cameFrom } from './cajaHistory.js';
import {
  resolveCajaBranchHubPath,
  resolveCajaBranchHubLabel,
} from '@shared/navigation/appNavResolver';

/** Ancho del slot del botón atrás (debe coincidir con AgendaUnifiedBar). */
export const CAJA_BACK_SLOT_WIDTH_PX = { xs: 32, sm: 26 };

const commonButtonSx = {
  width: { xs: CAJA_BACK_SLOT_WIDTH_PX.xs, sm: CAJA_BACK_SLOT_WIDTH_PX.sm },
  height: { xs: CAJA_BACK_SLOT_WIDTH_PX.xs, sm: CAJA_BACK_SLOT_WIDTH_PX.sm },
  padding: { xs: 0.25, sm: 0.125 },
  minWidth: { xs: CAJA_BACK_SLOT_WIDTH_PX.xs, sm: CAJA_BACK_SLOT_WIDTH_PX.sm },
  minHeight: { xs: CAJA_BACK_SLOT_WIDTH_PX.xs, sm: CAJA_BACK_SLOT_WIDTH_PX.sm },
  '& .MuiSvgIcon-root': { fontSize: { xs: '1.1rem', sm: '1.1rem' } },
  '&:hover': { backgroundColor: 'action.hover' },
};

const backSlotSx = {
  width: { xs: CAJA_BACK_SLOT_WIDTH_PX.xs, sm: CAJA_BACK_SLOT_WIDTH_PX.sm },
  height: { xs: CAJA_BACK_SLOT_WIDTH_PX.xs, sm: CAJA_BACK_SLOT_WIDTH_PX.sm },
  flexShrink: 0,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
};

/**
 * Toolbar izquierda Caja: botón «atrás» al nivel superior (subpágina → sección → Finanzas).
 * El slot se reserva siempre; en Finanzas, la raíz, no hay botón.
 */
export default function CajaToolbarLeft() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const section = matchCajaSection(pathname);

  const branchHubPath = useMemo(
    () => resolveCajaBranchHubPath(pathname),
    [pathname],
  );
  const branchHubLabel = useMemo(
    () => resolveCajaBranchHubLabel(pathname),
    [pathname],
  );

  const backAction = useMemo(() => {
    if (!branchHubPath) return null;
    return {
      key: 'branchBack',
      icon: <ArrowBack />,
      label: branchHubLabel || 'Volver',
      tooltip: `Volver a ${branchHubLabel || 'hub'}`,
      color: 'text.secondary',
      hoverColor: 'primary.main',
      buttonSx: commonButtonSx,
      onClick: () => {
        // Si venimos del hub, retroceder; si no (enlace directo), ocupar su lugar en el historial.
        if (cameFrom(branchHubPath)) navigate(-1);
        else navigate(branchHubPath, { replace: true });
      },
    };
  }, [branchHubPath, branchHubLabel, navigate]);

  if (!section) return null;

  return (
    <Box sx={backSlotSx} aria-hidden={!backAction}>
      {backAction ? <SystemButtons actions={[backAction]} gap={0.25} /> : null}
    </Box>
  );
}
