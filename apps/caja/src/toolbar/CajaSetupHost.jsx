import React, { useMemo, useState } from 'react';
import { AddOutlined, AutorenewOutlined } from '@mui/icons-material';
import { SystemButtons } from '@shared/components/common/SystemButtons';
import { TOOLBAR_ICON_BUTTON_SX } from '@shared/components/common/ToolbarAddButton';
import SetupPageDialog from '../finanzas/SetupPageDialog.jsx';
import { MercadoPagoSyncDialog } from '../finanzas/conexiones/index.js';
import {
  CAJA_TOOLBAR_SETUP_PAGES,
  renderCajaToolbarSetup,
} from './cajaToolbarSetups.jsx';
import { useCajaSetup } from './useCajaSetup.js';
import { CAJA_UNDO_SCOPE } from '../undo/cajaUndoPlan.js';

function dispatchSetupAdd(setup) {
  window.dispatchEvent(new CustomEvent('headerAddButtonClicked', {
    detail: {
      type: setup?.addEventType || setup?.id,
    },
  }));
}

/**
 * Host único de los popups setup (+ sync/add en header del dialog).
 * El estado vive en la URL (`?setup=cuentas|monedas|contactos`), ver `useCajaSetup`.
 */
export default function CajaSetupHost() {
  const { setupId, cuentaId, closeSetup } = useCajaSetup();
  const [syncOpen, setSyncOpen] = useState(false);
  const openSetupId = setupId && CAJA_TOOLBAR_SETUP_PAGES[setupId] ? setupId : null;
  const openSetup = openSetupId ? CAJA_TOOLBAR_SETUP_PAGES[openSetupId] : null;
  // Dentro del detalle de una cuenta el alta es de movimientos (botón propio del panel).
  const inCuentaDetail = openSetupId === 'cuentas' && !!cuentaId;

  const setupHeaderActions = useMemo(() => {
    if (!openSetup?.headerActions?.length) return null;
    const actions = [];
    if (openSetup.headerActions.includes('sync')) {
      actions.push({
        key: 'setup-sync',
        icon: <AutorenewOutlined />,
        label: 'Sincronizar',
        tooltip: 'Sincronizar cuenta',
        color: 'primary.main',
        hoverColor: 'primary.main',
        buttonSx: TOOLBAR_ICON_BUTTON_SX,
        onClick: () => setSyncOpen(true),
      });
    }
    if (openSetup.headerActions.includes('backfill')) {
      actions.push({
        key: 'setup-backfill',
        icon: <AutorenewOutlined />,
        label: 'Detectar desde MP',
        tooltip: 'Detectar contactos desde Mercado Pago',
        color: 'primary.main',
        hoverColor: 'primary.main',
        buttonSx: TOOLBAR_ICON_BUTTON_SX,
        onClick: () => window.dispatchEvent(new CustomEvent('contactosBackfillRequested')),
      });
    }
    if (openSetup.headerActions.includes('add') && !inCuentaDetail) {
      actions.push({
        key: 'setup-add',
        icon: <AddOutlined />,
        label: 'Agregar',
        tooltip: `Nueva ${openSetup.title?.toLowerCase?.() || 'entrada'}`,
        color: 'primary.main',
        hoverColor: 'primary.main',
        buttonSx: TOOLBAR_ICON_BUTTON_SX,
        onClick: () => dispatchSetupAdd(openSetup),
      });
    }
    // El popup tapa la barra: el deshacer también va acá
    return (
      <>
        <SystemButtons.ScopedUndoButton scope={CAJA_UNDO_SCOPE} buttonSx={TOOLBAR_ICON_BUTTON_SX} />
        {actions.length > 0 && <SystemButtons actions={actions} gap={{ xs: 0.02, sm: 0.1 }} />}
      </>
    );
  }, [openSetup, inCuentaDetail]);

  return (
    <>
      <SetupPageDialog
        open={!!openSetup}
        onClose={closeSetup}
        title={openSetup?.title || ''}
        subtitle={openSetup?.subtitle}
        headerActions={setupHeaderActions}
      >
        {openSetupId ? renderCajaToolbarSetup(openSetupId) : null}
      </SetupPageDialog>
      <MercadoPagoSyncDialog open={syncOpen} onClose={() => setSyncOpen(false)} />
    </>
  );
}

export { dispatchSetupAdd };
