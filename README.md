# Technologies

Apps internas de Attadia: **Foco**, **Caja** (antes Atta) y **Pulso**, con un backend común.

Monorepo de npm workspaces y Turborepo. Repositorio: [`poloatt/technologies`](https://github.com/poloatt/technologies). El HQ del holding vive en `projects/attadia.com`, no en esta carpeta.

## Paquetes

| Carpeta | Qué es | Puerto local | Producción | README |
|---|---|---|---|---|
| `apps/foco` | Tareas, agenda, hábitos, rutinas y objetivos | 5176 | foco.attadia.com | [Foco](apps/foco/README.md) |
| `apps/caja` | Finanzas, propiedades e inventario | 5174 | caja.attadia.com | [Caja](apps/caja/README.md) |
| `apps/pulso` | Salud y nutrición | 5175 | pulso.attadia.com | [Pulso](apps/pulso/README.md) |
| `apps/unificada` | Las tres apps en una sola, en desarrollo | 5173 | Sin desplegar | [App única](apps/unificada/README.md) |
| `apps/shared` | Código común de las tres apps | — | — | [Shared](apps/shared/README.md) |
| `apps/backend` | API Express + MongoDB | 5000 (proxy de Vite) | api.attadia.com | Sin README propio; ver [Integraciones](#integraciones) |
| `apps/robin` | IA de las tres apps, en desarrollo. Hoy solo funciona en Pulso | — | — | [Robin](apps/robin/README.md) |

## Desarrollo

Requiere Node 18 o superior y npm 9 o superior. Desde la raíz:

```bash
npm install
npm run dev               # todas las apps y el backend
npm run dev:foco+backend  # solo Foco y el backend
npm run dev:caja          # también dev:foco, dev:pulso, dev:unificada y dev:backend
```

Las apps llaman a `/api` y Vite lo redirige a `http://127.0.0.1:5000`. En desarrollo el backend usa el puerto 5000 por defecto; en producción, 8080. `PORT` cambia cualquiera de los dos.

> **Antes de probar cambios en local**, revisá a qué base apunta `apps/backend/.env`. Si es la de producción, lo que hagas en `localhost` modifica datos reales.

| Comando | Qué hace |
|---|---|
| `npm run build` | Compila las apps |
| `npm run build:foco` / `build:caja` / `build:pulso` / `build:unificada` | Compila una sola |
| `npm test` | Tests del backend (Jest) y de Robin (`node --test`) |
| `npm run lint` | ESLint en cada paquete |
| `npm run generate:icons` | Regenera los iconos PNG desde el SVG de cada app |

Los tests de la lógica de Shared y de Foco también están en `apps/backend/src/**/__tests__`.

## Integraciones

| Integración | La usa | Guía |
|---|---|---|
| Mercado Pago | Caja | [README Mercado Pago](apps/backend/docs/README-mercado-pago.md) |
| Google Tasks y Calendar | Foco | [README Google Sync](apps/backend/docs/README-google-sync.md) |

## Mantener la documentación al día

Un cambio que agrega, mueve o quita una ruta, un módulo, una variable de entorno o un script actualiza su README en el mismo commit.

Hay **un README por app y uno por integración**. Si algo no tiene lugar, se agrega una sección al que corresponda en vez de crear otra guía.
