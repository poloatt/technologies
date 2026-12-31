import React from 'react';
import CajaBranchSectionNav from '../navigation/CajaBranchSectionNav';
import { getCajaHubBranchConfig } from '../hub/config/cajaHubBranchConfig.js';

const BRANCH_ID = 'propiedades';

/** Navegación contextual rama Propiedades. */
export default function PropiedadesSectionNav() {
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
