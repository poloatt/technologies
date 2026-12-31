import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Box, ButtonBase, Typography } from '@mui/material';
import { CollapsibleSection } from '@shared/components/collapse';
import { FONT_SIZE, hubEyebrowSx } from '@shared/tipografia';

const INITIAL_BATCH_SIZE = 25;
const BATCH_STEP = 25;

/**
 * Grupo de contactos: la sección plegable compartida, con las filas
 * agregadas por lotes (IntersectionObserver). El color de acento va solo en el icono.
 */
const ContactoGroupSection = memo(function ContactoGroupSection({
  title,
  count,
  icon = null,
  accentColor = null,
  defaultExpanded = true,
  children,
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [visibleCount, setVisibleCount] = useState(INITIAL_BATCH_SIZE);
  const sentinelRef = useRef(null);

  const childArray = useMemo(() => React.Children.toArray(children), [children]);
  const totalChildren = childArray.length;
  const hasMore = visibleCount < totalChildren;

  // Si la lista se achica (por filtro/búsqueda), normalizar el lote visible
  useEffect(() => {
    if (totalChildren <= INITIAL_BATCH_SIZE && visibleCount !== INITIAL_BATCH_SIZE) {
      setVisibleCount(INITIAL_BATCH_SIZE);
    }
  }, [totalChildren, visibleCount]);

  // Cargar el siguiente lote automáticamente al acercarse al final del grupo
  useEffect(() => {
    if (!expanded || !hasMore) return undefined;
    const node = sentinelRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleCount((prev) => Math.min(prev + BATCH_STEP, totalChildren));
        }
      },
      { rootMargin: '200px 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [expanded, hasMore, totalChildren]);

  const renderedIcon = useMemo(() => {
    if (!icon) return null;
    if (React.isValidElement(icon)) return icon;
    const IconComp = icon;
    return <IconComp sx={{ fontSize: 14, color: accentColor || 'text.secondary' }} />;
  }, [icon, accentColor]);

  const visibleChildren = hasMore ? childArray.slice(0, visibleCount) : childArray;
  const remaining = totalChildren - visibleChildren.length;

  return (
    <CollapsibleSection
      title={title}
      count={count}
      headerLeading={renderedIcon}
      collapsible
      animated
      expanded={expanded}
      onToggle={() => setExpanded((v) => !v)}
      shellSx={{ mb: 0 }}
      contentSx={{ px: 0, py: 0 }}
    >
      {visibleChildren}
      {hasMore && (
        <Box
          ref={sentinelRef}
          sx={{
            borderTop: '1px solid',
            borderColor: 'divider',
          }}
        >
          <ButtonBase
            type="button"
            onClick={() =>
              setVisibleCount((prev) => Math.min(prev + BATCH_STEP, totalChildren))
            }
            sx={{
              width: '100%',
              py: 0.75,
              px: 1.5,
              borderRadius: 0,
              justifyContent: 'center',
              '&:hover': { bgcolor: 'action.hover' },
            }}
          >
            <Typography
              sx={{
                ...hubEyebrowSx,
                fontSize: FONT_SIZE['2xs'],
                color: 'text.secondary',
              }}
            >
              Mostrar más ({remaining} restantes)
            </Typography>
          </ButtonBase>
        </Box>
      )}
    </CollapsibleSection>
  );
});

export default ContactoGroupSection;
