import React, { useState } from 'react';
import { Box, Button, Dialog, DialogActions, DialogContent, Typography } from '@mui/material';
import { isUnifiedApp } from '../../config/appMode.js';
import currentConfig from '../../config/envConfig';
import { getPwaAppMeta, showMovedToFoco } from '../../config/pwaConfig';
import { isStandalonePwa } from '../../hooks/usePwaInstall';
import { getCurrentAppKey } from '../../utils/navigationUtils';

const SNOOZE_KEY = 'attadia_aviso_foco';
const SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;
const HOME = { caja: '/finanzas', pulso: '/data' };

function isSnoozed() {
  try {
    return Date.now() - Number(localStorage.getItem(SNOOZE_KEY)) < SNOOZE_MS;
  } catch {
    return false;
  }
}

function getSteps(label) {
  const { userAgent, maxTouchPoints } = window.navigator;
  // iPadOS se presenta como Mac
  if (/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) {
    return [
      'Abrí foco.attadia.com en Safari, tocá Compartir y elegí «Agregar a inicio».',
      `Mantené apretado el ícono de ${label} y elegí «Eliminar app».`,
    ];
  }
  if (/Android/.test(userAgent)) {
    return [
      'Abrí Foco y, en el menú ⋮ del navegador, elegí «Instalar app».',
      `Mantené apretado el ícono de ${label} y elegí «Desinstalar».`,
    ];
  }
  return [
    'Abrí Foco y tocá el ícono de instalar en la barra de direcciones.',
    `En esta ventana, abrí el menú ⋮ y elegí «Desinstalar ${label}».`,
  ];
}

/** Una web no puede desinstalarse sola: en las Caja y Pulso instaladas, explica cómo pasarse a Foco. */
export default function MovedToFocoNotice() {
  const appKey = getCurrentAppKey();
  const [open, setOpen] = useState(
    () => showMovedToFoco && !isUnifiedApp && Boolean(HOME[appKey]) && isStandalonePwa() && !isSnoozed()
  );
  if (!open) return null;

  const { label } = getPwaAppMeta(appKey);
  const snooze = () => {
    try {
      localStorage.setItem(SNOOZE_KEY, String(Date.now()));
    } catch {
      // sin almacenamiento: vuelve a aparecer al abrir la app
    }
    setOpen(false);
  };

  return (
    <Dialog open onClose={snooze} fullWidth maxWidth="xs" aria-labelledby="aviso-foco">
      <DialogContent sx={{ p: 3, pb: 1 }}>
        <Typography id="aviso-foco" component="h2" variant="h6" gutterBottom>
          {label} ahora está en Foco
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Tareas, Caja y Pulso están juntas en una sola app, con tu misma cuenta y tus mismos datos. Ya no necesitás esta.
        </Typography>
        <Box component="ol" sx={{ pl: 2.5, my: 2, '& li': { mb: 1, typography: 'body2' } }}>
          {getSteps(label).map((step) => <li key={step}>{step}</li>)}
        </Box>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={snooze} sx={{ color: 'text.secondary', minHeight: 44 }}>Más tarde</Button>
        <Button
          variant="contained"
          href={`${currentConfig.frontendUrls.foco}${HOME[appKey]}`}
          target="_blank"
          rel="noopener noreferrer"
          sx={{ minHeight: 44 }}
        >
          Abrir Foco
        </Button>
      </DialogActions>
    </Dialog>
  );
}
