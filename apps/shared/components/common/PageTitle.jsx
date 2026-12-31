import { Typography } from '@mui/material';
import { pageTitleSx } from '../../tipografia';

/** Título de página o de columna, compartido por Foco y Caja. */
export default function PageTitle({ children, component = 'h1', sx, ...props }) {
  return (
    <Typography
      variant="subtitle2"
      component={component}
      sx={[pageTitleSx, ...(Array.isArray(sx) ? sx : [sx])]}
      {...props}
    >
      {children}
    </Typography>
  );
}
