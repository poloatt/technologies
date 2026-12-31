import { styled, alpha } from '../../utils/materialImports';
import { TextField, Box, Chip, TableContainer, IconButton } from '../../utils/materialImports';
import { FONT_SIZE } from '../../tipografia';

// Estilos compartidos para ContratoCuotasSection
export const StyledTableContainer = styled(TableContainer)(({ theme }) => ({
  borderRadius: 0,
  backgroundColor: 'transparent',
  '& .MuiTable-root': {
    backgroundColor: 'transparent'
  },
  '& .MuiTableCell-root': {
    borderColor: theme.palette.divider,
    padding: theme.spacing(1, 1.5),
    fontSize: FONT_SIZE.base
  },
  '& .MuiTableHead-root .MuiTableCell-root': {
    backgroundColor: theme.palette.background.paper,
    fontWeight: 600,
    fontSize: FONT_SIZE.md,
    textTransform: 'uppercase',
    letterSpacing: '0.5px'
  }
}));

export const StyledCuotasTextField = styled(TextField)(({ theme }) => ({
  '& .MuiOutlinedInput-root': {
    borderRadius: 0,
    backgroundColor: theme.palette.background.paper,
    '& fieldset': {
      borderColor: theme.palette.divider
    },
    '&:hover fieldset': {
      borderColor: theme.palette.primary.main
    },
    '&.Mui-focused fieldset': {
      borderColor: theme.palette.primary.main
    }
  },
  '& .MuiInputBase-input': {
    fontSize: FONT_SIZE.base,
    padding: theme.spacing(0.5, 1)
  }
}));

export const StyledCuotasChip = styled(Chip)(({ theme, customcolor }) => ({
  borderRadius: 0,
  height: 24,
  fontSize: FONT_SIZE.sm,
  backgroundColor: customcolor ? alpha(customcolor, 0.1) : 'transparent',
  color: customcolor || theme.palette.text.secondary,
  border: customcolor ? `1px solid ${customcolor}` : `1px solid ${theme.palette.divider}`
}));

export const StyledCuotasIconButton = styled(IconButton)(({ theme }) => ({
  borderRadius: 0,
  color: 'primary.main',
  '&:hover': { 
    backgroundColor: 'action.hover' 
  }
}));

export const StyledCuotasCheckbox = styled(Box)(({ theme }) => ({
  '& .MuiCheckbox-root': {
    borderRadius: 0,
    color: theme.palette.text.secondary,
    '&.Mui-checked': {
      color: 'success.main'
    }
  }
})); 