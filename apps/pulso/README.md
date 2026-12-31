# Pulso

App de salud y nutrición.

React + Vite + MUI, con Three.js para los modelos del cuerpo. Puerto 5175 en local, `pulso.attadia.com` en producción (Vercel).

```bash
npm run dev:pulso     # desde la raíz; necesita también npm run dev:backend
npm run build:pulso
```

## Pantallas

| Ruta | Pantalla | Estado |
|---|---|---|
| `/data` | Mapa del cuerpo, controles y registros de salud. Es la pantalla inicial | En uso |
| `/nutricion` | Comidas: frecuencia, días, ingredientes y macros | En uso |
| `/lab` | Laboratorio | En construcción |
| `/configuracion`, `/configuracion/perfil`, `/configuracion/preferencias` | Páginas de Shared | En uso |

`/datacorporal` y `/dieta` redirigen a `/data` y `/nutricion`. `/salud` también es solo una redirección. `pages/DataCorporal.jsx` y `components/bodycomposition/` (peso y composición corporal) siguen en el código, pero ninguna ruta los muestra.

## Estructura de `src/`

| Carpeta | Contenido |
|---|---|
| `pages/` | Pantallas |
| `components/data/` | Mapa del cuerpo y atlas de huesos, músculos y órganos |
| `components/bodycomposition/` | Tabla y formulario de composición corporal, sin ruta |
| `pulso/` | Barra superior y rutas del módulo |
| `toolbarConfig.js` | Registra las barras de Pulso en Shared |

## Data

`BodyMap.jsx` muestra el cuerpo por zonas: ojos, piel, sangre, cabeza, pecho, abdomen, brazos y piernas.

- Cada **control** pertenece a una zona y tiene un plazo en días.
- Un control está vencido si no tiene un estudio o una revisión con estado `HECHO`, o si ya pasó el plazo desde el último. Un turno pendiente no lo pone al día.
- Los registros son de tipo `TURNO`, `ESTUDIO`, `REVISION` o `COPAGO`.

La regla está en `@shared/pulso/controlStatus.js`.

### Modelos 3D

| Capa | Componente | Origen |
|---|---|---|
| Huesos | `NamedSkeleton.jsx` | `public/bones/skeleton.bin`, de BodyParts3D. Licencia en `public/bones/NOTICE.txt` |
| Músculos | `MuscleAtlas.jsx` | `public/muscles/body-raw.glb`, de Z-Anatomy |
| Órganos | `OrganAtlas.jsx` | Human Reference Atlas (CC BY 4.0), desde `cdn.humanatlas.io`: necesita conexión |

`boneGroups.js`, `muscleGroups.js` y `@shared/pulso/dataTemplates.js` relacionan las piezas de los modelos con zonas y grupos. El último está en Shared porque el backend lo usa para el catálogo de Robin.

## Nutrición

Las comidas se guardan solas, unos 400 ms después del último cambio. El ciclo de dieta, las franjas y los totales están en `@shared/pulso/dietCycle.js`; la relación entre dieta y hábitos, en `@shared/pulso/dietHabitLink.js`.

## Robin

[Robin](../robin/README.md), la IA de las tres apps, hoy funciona solo acá. Aparece en Data y en Nutrición con `<RobinDock>`, importado desde `@attadia/robin/ui`, y se le pueden soltar archivos en la pantalla. Después de guardar emite `robin-changed`, y la pantalla recarga los datos.

## En desarrollo

Pulso no está terminada:

- **Laboratorio:** la pantalla está en construcción.
- **Composición corporal:** tiene código y API, pero ninguna ruta.
- **Despensa y compras:** el backend ya compara los ingredientes con el inventario y los gastos de Caja (`GET /api/dietas/despensa`), pero ninguna pantalla lo muestra. Es la base de las [compras automáticas](../robin/README.md#compras-automáticas).

## Datos

| Uso | API |
|---|---|
| Controles y registros | `/api/salud/controles`, `/api/salud/items` |
| Comidas, plan, menú y despensa | `/api/dietas/*` |
| Composición corporal | `/api/datacorporal` |
| Robin | `/api/robin/models`, `/api/robin/chat` |
