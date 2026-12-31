// Service worker de la app única. Reemplaza al de Foco (v7) en foco.attadia.com:
// conserva el prefijo para borrar sus cachés al activarse.
const CACHE_PREFIX = 'foco-cache-'
const CACHE_NAME = `${CACHE_PREFIX}v8`
const OFFLINE_URL = '/sin-conexion.html'
const MAX_ASSETS = 200

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.add(new Request(OFFLINE_URL, { cache: 'reload' })))
      .then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  )
})

/** Un deploy viejo puede responder el HTML de la app en lugar del archivo: eso no se guarda. */
const isAsset = (response) => response.ok && !(response.headers.get('content-type') || '').includes('text/html')

async function trim(cache) {
  const assets = (await cache.keys()).filter(({ url }) => new URL(url).pathname.startsWith('/assets/'))
  await Promise.all(assets.slice(0, Math.max(0, assets.length - MAX_ASSETS)).map((request) => cache.delete(request)))
}

/** El nombre de cada archivo de /assets/ cambia con su contenido: la copia guardada siempre sirve. */
async function fromCacheFirst(event) {
  const cache = await caches.open(CACHE_NAME)
  const cached = await cache.match(event.request)
  if (cached) return cached
  const response = await fetch(event.request)
  if (isAsset(response)) {
    const copy = response.clone()
    event.waitUntil(cache.put(event.request, copy).then(() => trim(cache)).catch(() => {}))
  }
  return response
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return

  // El HTML siempre sale de la red: uno viejo apunta a archivos que ya no existen
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request, { cache: 'no-store' }).catch(() => caches.match(OFFLINE_URL)))
    return
  }
  if (url.pathname.startsWith('/assets/')) event.respondWith(fromCacheFirst(event))
})
