import net from 'node:net';

const RESTART_WAIT_MS = 20000;

function isListening({ hostname, port }) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: hostname, port: Number(port) });
    const done = (ok) => { socket.destroy(); resolve(ok); };
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

async function waitUntilListening(url) {
  const limit = Date.now() + RESTART_WAIT_MS;
  while (!(await isListening(url)) && Date.now() < limit) {
    await new Promise((resolve) => { setTimeout(resolve, 250); });
  }
}

/**
 * El backend local se reinicia al guardar un archivo: las peticiones esperan a que vuelva en vez
 * de fallar. Una lectura cortada a la mitad se repite; una escritura no, porque pudo guardarse.
 */
function surviveRestarts(proxy, target) {
  const url = new URL(target);
  const send = proxy.web.bind(proxy);
  proxy.web = async (req, res, options) => {
    await waitUntilListening(url);
    send(req, res, options, async (error) => {
      if (req.method !== 'GET' || res.headersSent || res.destroyed) {
        proxy.emit('error', error, req, res);
        return;
      }
      await waitUntilListening(url);
      send(req, res, options);
    });
  };
}

/**
 * Proxy /api en dev → backend local, o `DEV_API_TARGET` (p. ej. una API simulada). Usar 127.0.0.1 (no localhost) por dual-stack en Windows.
 */
export function createDevApiProxy(mode = 'development') {
  const target = mode === 'development'
    ? (process.env.DEV_API_TARGET || 'http://127.0.0.1:5000')
    : (process.env.VITE_API_URL || 'https://api.attadia.com');

  return {
    '/api': {
      target,
      changeOrigin: true,
      secure: mode !== 'development',
      ws: true,
      ...(mode === 'development' && { configure: (proxy) => surviveRestarts(proxy, target) }),
    },
  };
}
