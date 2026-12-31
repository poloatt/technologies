import React from 'react';

/** Marca de la app única, sin círculo y en trazo fino, con los arcos girando. El estilo está en apps/unificada/index.html: es la misma que se ve antes de cargar React. */
export default function FocoLoader() {
  return (
    <svg className="foco-loader" viewBox="102 102 308 308" fill="none" stroke="#fff" strokeWidth="13" strokeLinecap="round" aria-hidden="true">
      <g className="foco-loader__arcs">
        <path d="M288.9 124.04A136 136 0 0 1 386.73 293.49" />
        <path d="M353.83 350.47A136 136 0 0 1 158.17 350.47" />
        <path d="M125.27 293.49A136 136 0 0 1 223.1 124.04" />
      </g>
      <circle cx="256" cy="256" r="31" fill="#fff" stroke="none" />
    </svg>
  );
}
