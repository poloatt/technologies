# Foco

Es la **app única**: tareas, agenda, hábitos, rutinas y objetivos, más las pantallas de [Caja](../caja/README.md) y [Pulso](../pulso/README.md).

React + Vite + MUI. Puerto 5173 en local, `foco.attadia.com` en producción (Vercel).

```bash
npm run dev:foco+backend   # desde la raíz: Foco y el backend
npm run build:foco
```

> **Datos reales:** si `apps/backend/.env` apunta a producción, lo que hagas en `localhost:5173` modifica datos reales. Para usar otra API, por ejemplo una simulada: `DEV_API_TARGET=http://127.0.0.1:5099`. Un build abierto en `localhost` sin `VITE_API_URL` también llama a `localhost:5000`.

## Cómo incluye a Caja y Pulso

Es la única app que importa de las otras. El código de Caja y Pulso sigue en su carpeta; acá está lo que las une:

| Archivo | Contenido |
|---|---|
| `src/main.jsx` | Sesión, barras de las tres apps y mapas de deshacer de Foco y Pulso |
| `src/App.jsx` | Providers y router: las rutas de `routes.jsx` de cada app, más las comunes |
| `src/UnifiedLayout.jsx` | Layout único. Recuerda la última pantalla y activa el deshacer y los popups de Caja solo en Caja |
| `src/RobinButton.jsx` | Botón de Robin del footer. Por ahora es solo visual: no usa el micrófono |
| `vite.config.js` | Define `VITE_APP_MODE=unificada`, que Shared lee como `isUnifiedApp`, y sirve los modelos 3D desde `apps/pulso/public` |

Una ruta nueva de Caja o Pulso se agrega en el `routes.jsx` de su app y aparece acá también.

- **App activa:** sale de la ruta. `/configuracion` conserva la app desde la que se abrió.
- **Footer en móvil:** Caja, Foco y Pulso, sin recargar. Al volver a una app se abre su última pantalla; al tocar la app en la que ya se está, su inicio.
- **Pulso en móvil:** Data, Nutrición y Lab van en la barra superior.
- **Header:** sin menú de apps. En móvil y tablet hay un acceso directo a Configuración.
- **Datos de Foco:** hábitos, tareas y la consulta a Google se piden solo en rutas de Foco.
- **Errores:** si falla una pantalla, el footer y las otras apps siguen funcionando.
- **Carga:** cada pantalla se baja al abrirla (`lazyWithRetry`, en shared) y las de inicio de las otras dos apps, a los 3 segundos. Si falta un archivo por un deploy nuevo, recarga sola, como máximo una vez por minuto.

## Pantallas de Foco

Casi todo ocurre en `/tareas`.

| Ruta | Qué muestra |
|---|---|
| `/tareas` | Lista de tareas o agenda, según el botón de la barra. Es la pantalla inicial |
| `/archivo` | Tareas completadas |
| `/configuracion`, `/configuracion/perfil`, `/configuracion/preferencias` | Páginas de Shared |

`/rutinas` y `/objetivos` ya no son páginas: redirigen a `/tareas` y abren su panel o ventana. `/agenda`, `/foco`, `/proyectos` y las rutas `/tiempo/...` son redirecciones de enlaces viejos.

## Conceptos

| Término | Significado |
|---|---|
| **Ahora / Hoy** | Eventos del día, tareas atrasadas y pendientes de hoy |
| **Luego** | Lo que vence después del día que se mira, por cercanía |
| **Backlog** | Pendientes sin fecha |
| **Evento** | Cita importada de Google Calendar. Es de solo lectura: ni se completa ni se atrasa |
| **Franja** | Mañana, tarde o noche. Un hábito diario puede tener varias, y cada una se completa aparte |
| **Rutina** | Grupo de hábitos que se hacen juntos. También se llama así al registro de cada día |
| **Objetivo** | Agrupa tareas; equivale a una lista de Google Tasks |

El glosario completo está en `@shared/copy/agendaTerminology.js`. Las reglas están en `@shared/utils/agendaRules.js` (tareas) y `@shared/habits` (hábitos).

## Estructura de `src/`

| Carpeta | Contenido |
|---|---|
| `pages/` | Contenedores de ruta |
| `features/tasks/list/` | Pantalla de tareas, detalle y acciones |
| `features/tasks/form/` | Formulario de tarea y armado de los datos que se envían |
| `features/tasks/drag/` | Arrastrar tareas entre Backlog, Ahora y Luego |
| `features/tasks/components/` | Filas y grupos de tareas, menú, acciones y delegar |
| `features/tasks/hooks/`, `features/tasks/api/` | Carga de datos, caché y llamadas a la API |
| `features/tasks/utils/` | Reglas para soltar y mover tareas |
| `features/tasks/google/` | Configuración de Google y consulta rápida |
| `features/tasks/archive/` | Archivo |
| `features/agenda/` | Calendario de día y semana, alta rápida, arrastre (`dnd/`) y cálculos (`utils/`) |
| `features/habits/components/`, `features/habits/routines/` | Iconos, formulario y asignación de hábitos a rutinas |
| `features/habits/context/`, `features/habits/hooks/` | Estado y preferencias de hábitos |
| `features/habits/carousel/` | Iconos de hábitos de Ahora y Luego |
| `features/habits/manager/` | Gestor de hábitos y rutinas |
| `features/rutinas/` | Panel de rutinas: hoy, otros días y lo ya hecho. Incluye su estado (`context/`) y su cliente de la API (`api/`) |
| `features/objetivos/` | Ventana de objetivos |
| `features/toolbar/` | Acciones de la barra superior |
| `domain/` | Rango de fechas de la lista |
| `routes.jsx`, `actionHistoryRoutes.js`, `useFocoSession.js` | Rutas, deshacer y precarga de las pantallas de Foco |
| `toolbarConfig.js` | Registro de barras |

## Comportamiento que conviene conocer

- **Precarga:** al iniciar sesión, `useFocoSession.js` pide hábitos, rutinas y tareas, y después agenda y objetivos.
- **Guardado:** completar o mover una tarea se ve al instante. Si el guardado falla, se reintenta o se deshace (`taskToggle.js`, `useMoveTarea.js`).
- **Rutinas de otro día:** mirar un día no crea su registro; se crea con la primera marca. Dar por hecho hoy un hábito de un día futuro cubre ese turno.
- **Google:** con la app visible y en uso, se consulta cada 90 segundos (`googleQuickSync.js`). Tras 5 minutos sin actividad se detiene hasta que se vuelve a usar.
- **Deshacer:** cada acción se registra con el ámbito de su pantalla (`@shared/hooks/useScopedUndo`).

### Eventos del navegador

| Evento | Efecto |
|---|---|
| `tareasChanged` | Hubo cambios en tareas; las vistas recargan |
| `openObjetivos` | Abre la ventana de objetivos |
| `openHabitsManager` | Abre el gestor de hábitos |
| `navigate`, `agendaSetViewMode` | Cambian la fecha o la vista de la agenda |
| `headerAddButtonClicked` | Botón **+** de la barra |

## Datos

| Uso | API |
|---|---|
| Lista, agenda y archivo | `/api/tareas/list`, `/api/tareas/agenda`, `/api/tareas` |
| Series recurrentes | `/api/tarea-series` |
| Objetivos | `/api/objetivos` |
| Registro diario de hábitos | `/api/rutinas` |
| Google | `/api/google-tasks`, `/api/google-calendar`. Ver [README Google Sync](../backend/docs/README-google-sync.md) |

## PWA

Es la app para instalar. El `id` del manifest no se cambia: así la Foco ya instalada se actualiza sola.

- **Ícono, pantallas de inicio de iPhone y favicon:** se dibujan en `scripts/generate-pwa.cjs`. Después de cambiar el dibujo: `npm run generate:pwa --workspace=apps/foco` y sumar el resultado al commit.
- **`public/sw.js`:** guarda los archivos de `/assets/` y muestra `sin-conexion.html` si no hay internet. El HTML y la API salen siempre de la red. En `localhost` no se registra.

## Caja y Pulso por separado

`caja.attadia.com` y `pulso.attadia.com` siguen publicadas. Para pasar a sus usuarios a Foco:

1. **Mercado Pago.** En su panel, sumar `https://foco.attadia.com/mercadopago/callback` a las Redirect URIs, sin borrar la de Caja.
2. **Aviso, ya encendido.** Las Caja y Pulso instaladas explican cómo pasarse a Foco. «Más tarde» lo oculta 3 días. Se apaga con `showMovedToFoco` en `apps/shared/config/pwaConfig.js`.
3. **Redirección, unas semanas después.** En Vercel, pasar `caja.attadia.com` y `pulso.attadia.com` al proyecto de Foco. `vercel.json` ya las redirige, de forma temporal (307) para poder volver atrás.

## En desarrollo

Falta conectar el botón de Robin.


Crear un hábito y elegir bien su cadencia es complejo. A futuro, [Robin](../robin/README.md#hábitos-que-se-ajustan) va a proponer ajustes según lo que se completa y lo que no, y va a armar y cerrar la [lista de compras](../robin/README.md#compras-automáticas).

## Tests

La lógica de Foco se prueba desde el backend, en `apps/backend/src/utils/__tests__` y `apps/backend/src/services/__tests__`. Jest resuelve `@foco/` hacia `apps/foco/src/`.
