import React from 'react';
import { ButtonBase } from '@mui/material';
import CollapseChevron from '@shared/components/common/CollapseChevron';
import { hubExpandButtonSx } from '@shared/styles/hubSectionStyles';

export default function HubExpandFooter({ expanded, onToggle, restCount }) {
  if (!restCount) return null;

  return (
    <ButtonBase onClick={onToggle} sx={hubExpandButtonSx}>
      <CollapseChevron expanded={expanded} />
      <span>{expanded ? 'Ver menos' : `Ver ${restCount} más`}</span>
    </ButtonBase>
  );
}
