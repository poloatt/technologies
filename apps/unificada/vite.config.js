import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import path from 'node:path'
import { createAppManualChunks } from '../shared/vite/manualChunks.js'
import { createDevApiProxy } from '../shared/vite/devProxy.js'

const PULSO_PUBLIC = path.resolve(__dirname, '../pulso/public')
const PULSO_MODELS = ['bones', 'muscles']

/** Sirve los modelos 3D de Pulso (23 MB) desde su carpeta, sin duplicarlos en el repositorio. */
function pulsoModels() {
  let outDir
  return {
    name: 'pulso-models',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir)
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const [, dir, name, ...rest] = (req.url || '').split('?')[0].split('/')
        const file = name && path.join(PULSO_PUBLIC, dir, path.basename(name))
        if (rest.length || !PULSO_MODELS.includes(dir) || !file || !fs.existsSync(file)) return next()
        res.setHeader('Content-Type', 'application/octet-stream')
        fs.createReadStream(file).pipe(res)
      })
    },
    writeBundle() {
      PULSO_MODELS.forEach((dir) => {
        fs.cpSync(path.join(PULSO_PUBLIC, dir), path.join(outDir, dir), { recursive: true })
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  const isProd = mode === 'production' || process.env.VITE_API_URL
  const appEnv = loadEnv(mode, __dirname, '')

  return {
    base: '/',
    plugins: [react(), pulsoModels()],
    resolve: {
      alias: {
        '@attadia/robin/ui': path.resolve(__dirname, '../robin/src/ui/index.js'),
        '@shared': path.resolve(__dirname, '../shared'),
        '@foco': path.resolve(__dirname, '../foco/src'),
        '@caja': path.resolve(__dirname, '../caja/src'),
        '@pulso': path.resolve(__dirname, '../pulso/src'),
      },
      // date-fns no va acá: los selectores de fecha de MUI usan la 2.x y las apps la 4.x
      dedupe: ['react', 'react-dom']
    },
    server: {
      host: 'localhost',
      port: 5173,
      strictPort: true,
      hmr: { clientPort: 5173, host: 'localhost', overlay: false },
      watch: {
        ignored: ['**/node_modules/**', '**/dist/**', '**/.git/**', '**/apps/backend/**', '**/.vite/**']
      },
      proxy: createDevApiProxy(mode),
    },
    cacheDir: process.env.VITE_CACHE_DIR || 'node_modules/.vite',
    optimizeDeps: {
      include: [
        '@mui/material',
        '@emotion/react',
        '@emotion/styled',
        '@mui/icons-material',
        '@mui/x-date-pickers',
        '@mui/x-date-pickers/DatePicker',
        '@mui/x-date-pickers/TimePicker',
        'date-fns',
        'react-router-dom',
        'notistack',
        'axios'
      ],
    },
    build: {
      outDir: 'dist',
      sourcemap: !isProd,
      minify: isProd,
      rollupOptions: { output: { manualChunks: createAppManualChunks } }
    },
    preview: { port: 5173 },
    define: {
      // Activa el modo app única en apps/shared/config/appMode.js
      'import.meta.env.VITE_APP_MODE': JSON.stringify('unificada'),
      'import.meta.env.VITE_ENVIRONMENT': JSON.stringify(mode),
      'import.meta.env.MODE': JSON.stringify(mode),
      'import.meta.env.VITE_APP_NAME': JSON.stringify('Foco'),
      'import.meta.env.VITE_API_URL': JSON.stringify(process.env.VITE_API_URL || appEnv.VITE_API_URL || ''),
    }
  }
})
