import React, { forwardRef } from 'react';
import { Box, Fade, GlobalStyles } from '@mui/material';
import CheckCircleOutlinedIcon from '@mui/icons-material/CheckCircleOutlined';
import ErrorOutlineOutlinedIcon from '@mui/icons-material/ErrorOutlineOutlined';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import WarningAmberOutlinedIcon from '@mui/icons-material/WarningAmberOutlined';
import {
  SnackbarContent,
  SnackbarProvider,
  closeSnackbar,
  enqueueSnackbar,
} from 'notistack';
import { FOOTER_CONFIG, SPACING } from '../../config/uiConstants';
import { FONT_SIZE, LINE_HEIGHT } from '../../tipografia';
import { thinOutline } from '../../utils/thinOutlineIcon';

/** Icono y color de cada tipo de aviso: única definición para todas las apps. */
const VARIANTS = {
  success: { Icon: thinOutline(CheckCircleOutlinedIcon), color: 'success.main' },
  error: { Icon: thinOutline(ErrorOutlineOutlinedIcon), color: 'error.light' },
  warning: { Icon: thinOutline(WarningAmberOutlinedIcon), color: 'warning.main' },
  info: { Icon: thinOutline(InfoOutlinedIcon), color: 'text.secondary' },
  default: { Icon: null, color: 'text.secondary' },
};

/** Aviso con el aspecto de la app: plano, recto, con el color solo en el icono. Un toque lo cierra. */
const AppNotice = forwardRef(function AppNotice({ id, message, variant, action, className, style }, ref) {
  const { Icon, color } = VARIANTS[variant] || VARIANTS.default;
  return (
    <SnackbarContent
      ref={ref}
      className={className}
      style={style}
      role={variant === 'error' ? 'alert' : 'status'}
    >
      <Box
        onClick={() => closeSnackbar(id)}
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          width: '100%',
          minHeight: 36,
          px: 1.5,
          py: 0.75,
          boxSizing: 'border-box',
          bgcolor: 'background.default',
          color: 'text.primary',
          border: 1,
          borderColor: 'rgba(255, 255, 255, 0.12)',
          borderRadius: 0,
          fontSize: FONT_SIZE.sm,
          lineHeight: LINE_HEIGHT.normal,
          overflowWrap: 'anywhere',
          cursor: 'pointer',
        }}
      >
        {Icon && <Icon sx={{ fontSize: 18, flexShrink: 0, color }} />}
        <Box sx={{ flex: 1, minWidth: 0 }}>{message}</Box>
        {action && (
          <Box onClick={(event) => event.stopPropagation()} sx={{ flexShrink: 0 }}>
            {typeof action === 'function' ? action(id) : action}
          </Box>
        )}
      </Box>
    </SnackbarContent>
  );
});

const COMPONENTS = {
  default: AppNotice,
  success: AppNotice,
  error: AppNotice,
  warning: AppNotice,
  info: AppNotice,
};

const CONTAINER_CLASS = 'app-notices';
const GAP = 8;
/** Fundido corto: el deslizamiento de notistack cruza la barra inferior y tapa los otros avisos. */
const TRANSITION_MS = { enter: 160, exit: 120 };

/** Por encima del footer o de la barra inferior, y de los diálogos. */
const containerStyles = (theme) => ({
  [`.notistack-SnackbarContainer.${CONTAINER_CLASS}`]: {
    zIndex: theme.zIndex.tooltip,
    bottom: FOOTER_CONFIG.height + GAP,
    [theme.breakpoints.down('md')]: {
      bottom: `calc(${SPACING.bottomNavigationHeight}px + env(safe-area-inset-bottom, 0px) + ${GAP}px)`,
    },
  },
});

/**
 * Proveedor único de avisos. Va una sola vez por app, envolviendo todas las páginas: `useSnackbar`
 * fuera de él no muestra nada ni da error.
 */
export const CustomSnackbarProvider = ({ children, ...props }) => (
  <>
    <GlobalStyles styles={containerStyles} />
    <SnackbarProvider
      maxSnack={3}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      autoHideDuration={4000}
      dense
      preventDuplicate
      Components={COMPONENTS}
      TransitionComponent={Fade}
      transitionDuration={TRANSITION_MS}
      classes={{ containerRoot: CONTAINER_CLASS }}
      {...props}
    >
      {children}
    </SnackbarProvider>
  </>
);

const show = (variant) => (message, options = {}) => enqueueSnackbar(message, { ...options, variant });

/** Los mismos avisos, para código sin acceso al hook `useSnackbar`. */
export const snackbar = {
  success: show('success'),
  warning: show('warning'),
  info: show('info'),
  error: show('error'),
  show: (message, options = {}) => enqueueSnackbar(message, options),
  close: (key) => closeSnackbar(key),
};

export default CustomSnackbarProvider;
