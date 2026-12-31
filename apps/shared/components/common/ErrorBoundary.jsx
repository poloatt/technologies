import React from 'react';
import { Box, Typography, Button } from '@mui/material';
import { allowChunkRetry, isChunkError } from '../../utils/lazyWithRetry.jsx';

/**
 * `resetKey`: al cambiar, vuelve a intentar (en la app única, cada navegación).
 * `compact`: ocupa el alto de su contenedor en lugar de toda la pantalla.
 */
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
    this.retry = this.retry.bind(this);
  }

  static getDerivedStateFromError(error) {
    return { error: error || new Error('Error desconocido') };
  }

  componentDidMount() {
    window.addEventListener('online', this.retry);
  }

  componentDidCatch(error, errorInfo) {
    console.error('Error:', error);
    console.error('Error Info:', errorInfo);
    // Con conexión, lo más probable es un deploy nuevo: los archivos viejos ya no existen (app única, index.html)
    if (isChunkError(error)) window.recoverFromStaleDeploy?.();
  }

  componentDidUpdate(prevProps) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) this.reset();
  }

  componentWillUnmount() {
    window.removeEventListener('online', this.retry);
  }

  reset() {
    allowChunkRetry();
    this.setState({ error: null });
  }

  retry() {
    if (isChunkError(this.state.error)) this.reset();
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    const chunkFailed = isChunkError(error);
    const offline = chunkFailed && !navigator.onLine;
    return (
      <Box
        role="alert"
        sx={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          height: this.props.compact ? '100%' : '100vh',
          px: 3,
          textAlign: 'center',
          gap: 2
        }}
      >
        <Typography variant={this.props.compact ? 'body2' : 'h6'} color="text.secondary">
          {offline && 'Sin conexión. Se abre sola cuando vuelva.'}
          {chunkFailed && !offline && 'No se pudo cargar'}
          {!chunkFailed && 'Algo salió mal'}
        </Typography>
        <Button
          // Con conexión hay que recargar: el navegador recuerda los archivos que no encontró
          onClick={offline ? this.retry : () => window.location.reload()}
          variant="outlined"
          color="inherit"
        >
          {chunkFailed ? 'Reintentar' : 'Recargar página'}
        </Button>
      </Box>
    );
  }
}

export default ErrorBoundary;
