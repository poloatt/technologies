import React from 'react';
import CollapsibleSection from '@shared/components/collapse/CollapsibleSection.jsx';

/**
 * Sección agrupada de tareas (HOY, MAÑANA, RETRASADAS, etc.).
 * Wrapper sobre CollapsibleSection compartido.
 */
export default function TaskGroupSection(props) {
  return (
    <CollapsibleSection
      animated={false}
      withShadow
      {...props}
    />
  );
}
