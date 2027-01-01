# Shared

Código común de Foco, Caja y Pulso (`@attadia/shared`). No es una app ni se compila aparte: Vite lo incluye en cada una.

## Cómo importar

Las apps usan el alias `@shared`, definido en su `vite.config.js`:

```js
import { Layout } from '@shared/layouts/Layout';
import { useAuth } from '@shared/context/AuthContext';
import { resolveItemVisibility } from '@shared/habits';
```

Usar la ruta directa al archivo o al índice de la carpeta: no hay un índice general.

> **El backend también usa este código**, y sus tests cubren buena parte. Los archivos que importa no pueden depender de React, MUI ni del navegador. Entre ellos están `habits/domain/`, `habits/presentation/`, `pulso/` y varias utilidades de fecha y de tareas.

## Carpetas

| Carpeta | Contenido |
|---|---|
| `components/` | Componentes de interfaz (detalle abajo) |
| `config/` | URL de la API, cliente Axios, entorno, PWA y ámbitos de deshacer |
| `constants/` | Tipos de acción del historial |
| `context/` | Estado global: sesión, tema, barra lateral, formularios e historial |
| `copy/` | Textos y glosario de Ahora y Luego |
| `habits/` | Lógica de hábitos y rutinas (detalle abajo) |
| `hooks/` | Hooks de datos, interfaz y deshacer |
| `layouts/` | `Layout`: barras, contenido y navegación |
| `navigation/` | Menú, barras y resolución de rutas (detalle abajo) |
| `pages/` | Login, registro, perfil, preferencias y configuración |
| `public/` | Logos |
| `pulso/` | Reglas de salud y dieta de Pulso, y catálogo de músculos y órganos |
| `pwa/` | Aviso de instalación y apps de escritorio |
| `services/` | Cliente genérico de la API |
| `styles/` | Estilos compartidos: hub, tareas, filtros y ventanas |
| `tipografia/` | Familias, escala, pesos y presets de texto |
| `undo/` | Registro y reversión de acciones |
| `utils/` | Fechas, tareas, calendario, cuotas de crédito e iconos |
| `vite/` | Proxy de desarrollo y división de paquetes |

### `components/`

| Carpeta | Contenido |
|---|---|
| `auth/` | Retorno y error de inicio de sesión |
| `collapse/` | Secciones plegables |
| `common/` | Formularios, tablas, botones, carga, errores y ventanas |
| `forms/` | Campos del formulario de tareas y de hábitos |
| `habits/` | Configuración de cadencia de un hábito |
| `hub/` | Tarjeta y encabezado de hub |
| `pwa/` | Instalación de la app |
| `tasks/` | Bloque de evento y marca de origen Google |

### `habits/`

| Carpeta | Contenido |
|---|---|
| `domain/` | Completar, visibilidad, turnos adelantados, secciones y períodos. Sin React |
| `engine/` | Qué hábitos van en Ahora y en Luego |
| `utils/` | Cadencia, franjas horarias y posponer |
| `desktop/` | Agrupación para la vista de rutinas |
| `form/` | Valores por defecto y guardado de un hábito |
| `presentation/` | Reglas de los iconos. Sin React |

La semana va de lunes a domingo.

## Navegación

- `menuStructure.js` es la fuente del menú de las tres apps.
- `appNavResolver.js` deriva de ahí las páginas, la barra inferior y el destino de «atrás».
- `lastAppPath.js` guarda la última pantalla de cada app. Solo lo usa la app única.
- `toolbarRegistry.js` recibe las barras de cada app, que las registra en su `toolbarConfig.js`. Así Shared no importa código de las apps.

## Entorno

| Variable | Uso | Defecto en producción |
|---|---|---|
| `VITE_API_URL` | URL de la API | `https://api.attadia.com` |
| `VITE_FOCO_URL`, `VITE_CAJA_URL`, `VITE_PULSO_URL` | Enlaces entre apps | Sus dominios de `attadia.com` |

- `VITE_APP_MODE=unificada` lo define `apps/foco` al compilar; el código lo lee con `isUnifiedApp` (`config/appMode.js`).
- `DEV_API_TARGET` cambia el destino de `/api` en desarrollo, por ejemplo a una API simulada.
- `.env.example` tiene los valores por app.
- En desarrollo, Vite redirige `/api` a `http://127.0.0.1:5000`. Si el backend se está reiniciando, la petición espera hasta 20 segundos.
- En producción la sesión se comparte entre apps con una cookie de `.attadia.com`.

## Convenciones

- **Tipografía:** usar `FONT_SIZE` y los presets de `tipografia/`, no tamaños sueltos. Las familias se repiten como variables en `index.css`: cambiar ambas.
- **Hub:** los estilos comunes están en `styles/hubSectionStyles.js`.
- **Fechas:** respetan la zona horaria de las preferencias, no la del navegador.
- **Qué va acá:** lo que usan dos o más apps, lo que usan una app y el backend, y las piezas genéricas de interfaz (formularios, títulos, plegables) aunque hoy las use una sola. Lo propio de un dominio va en su app.
- **Dependencias:** Shared no importa de las apps, y las apps no importan entre sí. La excepción es `apps/foco`, la app única, que incluye Caja y Pulso.
