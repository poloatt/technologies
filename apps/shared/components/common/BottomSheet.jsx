import React from 'react';
import { Box, SwipeableDrawer } from '@mui/material';

/** Hoja inferior de móvil: la misma forma, asa y desplazamiento en toda la app. `footer` queda fijo. */
export default function BottomSheet({ open, onClose, footer = null, paperSx, sx, children }) {
  return (
    <SwipeableDrawer
      anchor="bottom"
      open={open}
      onClose={onClose}
      onOpen={() => {}}
      disableSwipeToOpen
      sx={sx}
      PaperProps={{
        sx: {
          bgcolor: 'background.default',
          backgroundImage: 'none',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          ...paperSx,
          borderRadius: '16px 16px 0 0',
        },
      }}
    >
      <Box
        sx={{ width: 40, height: 4, borderRadius: 2, bgcolor: 'divider', mx: 'auto', mt: 1, mb: 0.5, flexShrink: 0 }}
      />
      <Box sx={{ overflowY: 'auto', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        {children}
      </Box>
      {footer}
    </SwipeableDrawer>
  );
}
