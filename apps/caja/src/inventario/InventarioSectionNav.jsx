import React from 'react';
import CajaBranchSectionNav from '../navigation/CajaBranchSectionNav';
import { getCajaHubBranchConfig } from '../hub/config/cajaHubBranchConfig.js';

const BRANCH_ID = 'inventario';

/** Navegación contextual rama Inventario (hub en /propiedades/inventario). */
export default function InventarioSectionNav() {
  const config = getCajaHubBranchConfig(BRANCH_ID);
  return (
    <CajaBranchSectionNav
      branchId={config.branchId}
      sectionMeta={config.sectionMeta}
      statsEndpoints={config.statsEndpoints}
      hubSectionCards={config.hubSectionCards}
      hubExcludePageIds={config.hubExcludePageIds}
      ariaLabel={config.ariaLabel}
    />
  );
}
