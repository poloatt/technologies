# App única

Reúne Foco, Caja y Pulso en una sola app (nombre visible: Foco). Convive con las tres actuales, que siguen siendo las que están en producción. **Todavía no se despliega.**

React + Vite + MUI. Puerto 5173 en local. Va a vivir en `foco.attadia.com`, por eso usa el puerto que era de Foco; Foco sola quedó en el 5176.

```bash
npm run dev:unificada      # desde la raíz; necesita el backend en el puerto 5000
npm run build:unificada
```

> **Datos reales:** si `apps/backend/.env` apunta a producción, lo que hagas en `localhost:5173` modifica datos reales. Para usar otra API, por ejemplo una simulada: `DEV_API_TARGET=http://127.0.0.1:5099`. Un build abierto en `localhost` sin `VITE_API_URL` también llama a `localhost:5000`.

## Qué tiene y qué reutiliza

Es la única app que importa de las otras. Acá solo está lo que las une:

| Archivo | Contenido |
|---|---|
| `src/main.jsx` | Sesión y mapas de deshacer de Foco y Pulso |
| `src/App.jsx` | Providers y router: las rutas de `routes.jsx` de cada app, más las comunes |
| `src/UnifiedLayout.jsx` | Layout único. Recuerda la última pantalla y activa el deshacer y los popups de Caja solo en Caja |
| `src/RobinButton.jsx` | Botón de Robin del footer. Por ahora es solo visual: no usa el micrófono |
| `src/toolbarConfig.js` | Suma las barras de las tres apps |
| `vite.config.js` | Define `VITE_APP_MODE=unificada` y sirve los modelos 3D desde `apps/pulso/public` |

Una ruta nueva se agrega en el `routes.jsx` de su app y aparece en las dos.

## En qué se diferencia

Shared consulta `isUnifiedApp` (`@shared/config/appMode.js`), que sale de la compilación y no del dominio.

- **App activa:** sale de la ruta. `/configuracion` conserva la app desde la que se abrió.
- **Footer en móvil:** Caja, Foco y Pulso, sin recargar. Al volver a una app se abre su última pantalla; al tocar la app en la que ya se está, su inicio.
- **Pulso en móvil:** Data, Nutrición y Lab van en la barra superior.
- **Header:** sin menú de apps. En móvil y tablet hay un acceso directo a Configuración.
- **Datos de Foco:** hábitos, tareas y la consulta a Google se piden solo en rutas de Foco.
- **Errores:** si falla una pantalla, el footer y las otras apps siguen funcionando.
- **Carga:** cada pantalla se baja al abrirla (`lazyWithRetry`, en shared) y las de inicio de las otras dos apps, a los 3 segundos. Si falta un archivo por un deploy nuevo, recarga sola, como máximo una vez por minuto.

## PWA

Es la única app que queda para instalar. Conserva el `id` de Foco: la Foco ya instalada se actualiza sola.

- **Ícono, pantallas de inicio de iPhone y favicon:** se dibujan en `scripts/generate-pwa.cjs`. Después de cambiar el dibujo: `npm run generate:pwa --workspace=apps/unificada` y sumar el resultado al commit.
- **`public/sw.js`:** guarda los archivos de `/assets/` y muestra `sin-conexion.html` si no hay internet. El HTML y la API salen siempre de la red. En `localhost` no se registra.

## Pasos del reemplazo

`vercel.json` ya incluye las redirecciones, pero solo actúan cuando los dominios de Caja y Pulso se asignan al proyecto de esta app.

1. **Prueba.** En Vercel, proyecto nuevo con el mismo repositorio, Root Directory `apps/unificada` y el dominio `nueva.attadia.com`. En Render, sumar `https://nueva.attadia.com` a `CORS_ORIGINS`.
2. **Mercado Pago.** En su panel, sumar `https://foco.attadia.com/mercadopago/callback` a las Redirect URIs, sin borrar la de Caja.
3. **Reemplazo.** En Vercel, pasar `foco.attadia.com` del proyecto de Foco al nuevo. Para volver atrás, se devuelve el dominio.
4. **Aviso.** Poner `AVISO_FOCO_ACTIVO = true` en `apps/shared/config/pwaConfig.js` y publicar: las Caja y Pulso instaladas explican cómo pasarse a Foco.
5. **Redirección, unas semanas después.** Pasar `caja.attadia.com`, `atta.attadia.com` y `pulso.attadia.com` al proyecto nuevo. Son temporales (307) para poder volver atrás.
6. **Limpieza.** Borrar los proyectos viejos de Vercel y, en `apps/foco`, `apps/caja` y `apps/pulso`, lo que solo servía para publicarlas por separado. Sus pantallas se quedan: esta app las usa.

En local, para entrar con Google en Foco sola hay que sumar `http://localhost:5176` a `CORS_ORIGINS`.

## Falta

- Conectar el botón de Robin.
