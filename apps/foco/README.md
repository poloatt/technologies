# Foco

App de tareas, agenda, hábitos, rutinas y objetivos.

React + Vite + MUI. Puerto 5176 en local (el 5173 es de [la app única](../unificada/README.md)), `foco.attadia.com` en producción (Vercel).

```bash
npm run dev:foco+backend   # desde la raíz: Foco y el backend
npm run build:foco
```

## Pantallas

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
| `routes.jsx`, `actionHistoryRoutes.js`, `useFocoSession.js` | Rutas, deshacer y precarga. También los usa [la app única](../unificada/README.md) |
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

## En desarrollo

Crear un hábito y elegir bien su cadencia es complejo. A futuro, [Robin](../robin/README.md#hábitos-que-se-ajustan) va a proponer ajustes según lo que se completa y lo que no, y va a armar y cerrar la [lista de compras](../robin/README.md#compras-automáticas).

## Tests

La lógica de Foco se prueba desde el backend, en `apps/backend/src/utils/__tests__` y `apps/backend/src/services/__tests__`. Jest resuelve `@foco/` hacia `apps/foco/src/`.
