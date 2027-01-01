/** @jest-environment node */
import fs from 'node:fs';
import path from 'node:path';

const APP = path.resolve(process.cwd(), '../foco');
// Si cambian, el teléfono toma a Foco como otra app y no actualiza la instalada
const FOCO = { id: 'https://foco.attadia.com/', scope: '/' };
const readJson = (file) => JSON.parse(fs.readFileSync(path.join(APP, file), 'utf8'));
const publicFile = (url) => path.join(APP, 'public', url.split('?')[0]);

describe('despliegue de la app única', () => {
  it('conserva la identidad de la Foco ya instalada', () => {
    const { id, scope } = readJson('public/manifest.json');
    expect({ id, scope }).toEqual(FOCO);
  });

  it('todos los íconos y pantallas de inicio existen', () => {
    const { icons, shortcuts } = readJson('public/manifest.json');
    const html = fs.readFileSync(path.join(APP, 'index.html'), 'utf8');
    const linked = [...html.matchAll(/href="(\/[^"]+)"/g)].map(([, url]) => url);
    const urls = [...icons, ...shortcuts.flatMap((item) => item.icons)].map(({ src }) => src).concat(linked);
    expect(urls.length).toBeGreaterThan(15);
    expect(urls.filter((url) => !fs.existsSync(publicFile(url)))).toEqual([]);
  });

  it('solo redirige los dominios viejos, sin tocar foco.attadia.com', () => {
    const { redirects } = readJson('vercel.json');
    expect(redirects.map(({ has }) => has[0].value).sort())
      .toEqual(['caja.attadia.com', 'pulso.attadia.com']);
    redirects.forEach(({ source, destination, permanent }) => {
      expect({ source, destination, permanent }).toEqual({
        source: '/:path*', destination: 'https://foco.attadia.com/:path*', permanent: false,
      });
    });
  });

  it('Mercado Pago vuelve al dominio en el que se inició la conexión', async () => {
    const { getRedirectURI } = await import('../../../../caja/src/finanzas/conexiones/mercadopagoConfig.js');
    const at = (hostname) => {
      global.window = { location: { hostname, origin: `https://${hostname}` } };
      return getRedirectURI();
    };
    expect(at('foco.attadia.com')).toBe('https://foco.attadia.com/mercadopago/callback');
    expect(at('caja.attadia.com')).toBe('https://caja.attadia.com/mercadopago/callback');
    delete global.window;
  });
});
