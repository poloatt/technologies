import React from 'react';
import HubSectionHeader from '../hub/HubSectionHeader';

/** Cabecera de sección plegable: la misma de las secciones hub (Caja), con contador y chevron. */
export default function CollapseSectionHeader({
  expanded = true,
  onToggle,
  title,
  count,
  headerLeading = null,
  headerTrailing = null,
  collapsible = true,
  showDivider = true,
  headerSx,
  'aria-label': ariaLabel,
}) {
  return (
    <HubSectionHeader
      title={title}
      count={count}
      leading={headerLeading}
      trailing={headerTrailing}
      expanded={expanded}
      onToggle={collapsible ? onToggle : undefined}
      headerSx={{ borderBottom: showDivider ? 1 : 0, borderColor: 'divider', ...headerSx }}
      aria-label={ariaLabel}
    />
  );
}
