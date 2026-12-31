/**
 * Dibuja el ícono de la app única y genera todo lo que usa la PWA:
 * favicon, íconos del manifest, ícono de iOS y pantallas de inicio de iPhone.
 *
 * Uso, después de cambiar el dibujo: npm run generate:pwa --workspace=apps/unificada
 * El resultado va al repositorio: el build no depende de sharp.
 */
const fs = require('node:fs')
const path = require('node:path')
const sharp = require('sharp')

const ROOT = path.resolve(__dirname, '..')
const PUBLIC = path.join(ROOT, 'public')
const OUT = path.join(PUBLIC, 'pwa')
const BACKGROUND = '#181818' // background.default del tema

// [ancho, alto, densidad] en puntos CSS, vertical
const IPHONES = [
  [440, 956, 3], [430, 932, 3], [428, 926, 3], [420, 912, 3], [414, 896, 3], [414, 896, 2],
  [402, 874, 3], [393, 852, 3], [390, 844, 3], [375, 812, 3], [375, 667, 2],
]

const point = (radius, degrees) => {
  const angle = (degrees * Math.PI) / 180
  return `${(256 + radius * Math.sin(angle)).toFixed(2)} ${(256 - radius * Math.cos(angle)).toFixed(2)}`
}
const arc = (from, to) => `<path d="M${point(136, from)}A136 136 0 0 1 ${point(136, to)}"/>`

/** Un punto (el foco) y tres arcos, uno por app. Grueso en el ícono instalado; fino en la pantalla de inicio, igual que FocoLoader. */
const mark = (paint, { stroke = 34, dot = 40 } = {}) => `<g fill="none" stroke="${paint}" stroke-width="${stroke}" stroke-linecap="round">${arc(14, 106)}${arc(134, 226)}${arc(254, 346)}</g><circle cx="256" cy="256" r="${dot}" fill="${paint}"/>`

const DEFS = `<defs><linearGradient id="fondo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2e2e31"/><stop offset="1" stop-color="#101011"/></linearGradient><radialGradient id="luz" cx=".5" cy="0" r=".9"><stop offset="0" stop-color="#fff" stop-opacity=".1"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient><linearGradient id="marca" gradientUnits="userSpaceOnUse" x1="256" y1="103" x2="256" y2="409"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#c9c9ce"/></linearGradient></defs>`
const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${DEFS}${body}</svg>\n`
const icon = (corner) => svg(`<rect width="512" height="512" rx="${corner}" fill="url(#fondo)"/><rect width="512" height="512" rx="${corner}" fill="url(#luz)"/>${mark('url(#marca)')}`)

const rounded = icon(114)
const fullBleed = icon(0) // Android e iOS recortan la forma ellos mismos
const markOnly = svg(mark('url(#marca)', { stroke: 13, dot: 31 }))

const png = (source, size, file) => sharp(Buffer.from(source), { density: 300 }).resize(size, size).png({ compressionLevel: 9 }).toFile(path.join(OUT, file))

async function splash([width, height, ratio]) {
  const size = 144 * ratio
  const logo = await sharp(Buffer.from(markOnly), { density: 300 }).resize(size, size).png().toBuffer()
  const file = `inicio-${width * ratio}x${height * ratio}.png`
  await sharp({ create: { width: width * ratio, height: height * ratio, channels: 3, background: BACKGROUND } })
    .composite([{ input: logo, gravity: 'centre' }])
    .png({ palette: true, compressionLevel: 9 })
    .toFile(path.join(OUT, file))
  return `    <link rel="apple-touch-startup-image" media="(device-width: ${width}px) and (device-height: ${height}px) and (-webkit-device-pixel-ratio: ${ratio}) and (orientation: portrait)" href="/pwa/${file}" />`
}

async function main() {
  fs.rmSync(OUT, { recursive: true, force: true })
  fs.mkdirSync(OUT, { recursive: true })
  fs.writeFileSync(path.join(PUBLIC, 'foco-icon.svg'), rounded)

  await Promise.all([
    png(rounded, 32, 'icono-32.png'),
    png(rounded, 192, 'icono-192.png'),
    png(rounded, 512, 'icono-512.png'),
    png(fullBleed, 180, 'icono-ios-180.png'),
    png(fullBleed, 192, 'icono-adaptable-192.png'),
    png(fullBleed, 512, 'icono-adaptable-512.png'),
  ])
  const links = await Promise.all(IPHONES.map(splash))

  const htmlPath = path.join(ROOT, 'index.html')
  const html = fs.readFileSync(htmlPath, 'utf8')
  const block = /( *<!-- inicio-ios -->\n)[\s\S]*?( *<!-- \/inicio-ios -->)/
  if (!block.test(html)) throw new Error('Falta el bloque inicio-ios en index.html')
  fs.writeFileSync(htmlPath, html.replace(block, `$1${links.join('\n')}\n$2`))
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
