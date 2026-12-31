# Caja

App de finanzas, propiedades e inventario. Antes se llamaba Atta.

Este README cubre toda la app: [navegación](#navegación), [estructura](#estructura-de-src), [finanzas](#finanzas), [propiedades y contratos](#propiedades-y-contratos), [hub](#hub) y [datos](#datos).

React + Vite + MUI. Puerto 5174 en local, `caja.attadia.com` en producción (Vercel).

```bash
npm run dev:caja      # desde la raíz; necesita también npm run dev:backend
npm run build:caja
```

## Navegación

Caja no tiene pestañas ni barra inferior. **Finanzas es la única raíz** y todo se abre desde tarjetas.

| Ruta | Pantalla |
|---|---|
| `/finanzas` | Hub: movimientos del período y patrimonio (propiedades e inventario) |
| `/finanzas/transacciones` | Movimientos |
| `/finanzas/recurrente` | Transacciones recurrentes |
| `/finanzas/inversiones`, `/finanzas/dolares`, `/finanzas/creditos` | Libros propios; su tarjeta está oculta en el hub |
| `/propiedades` | Hub de propiedades. El detalle se abre en una ventana, sin ruta propia |
| `/propiedades/contratos`, `/propiedades/inquilinos` | Contratos e inquilinos |
| `/propiedades/inventario` | Hub de inventario |
| `/propiedades/inventario/en-propiedades`, `/propiedades/inventario/sin-ubicacion` | Listas de inventario |
| `/propiedades/autos` | En construcción |
| `/propiedades/transacciones`, `/propiedades/inventario/transacciones` | Movimientos vistos desde esa rama |
| `/mercadopago/callback` | Retorno de la conexión con Mercado Pago |
| `/configuracion`, `/configuracion/perfil`, `/configuracion/preferencias` | Páginas de Shared |

- **Atrás:** el destino lo define `resolveCajaBranchHubPath` en `@shared/navigation/appNavResolver`.
- **Historial:** `toolbar/cajaHistory.js` registra las pantallas visitadas.
- **Menú:** las páginas salen de `@shared/navigation/menuStructure`.

### Popups

Cuentas, Monedas y Contactos no tienen página. Se abren sobre la pantalla actual con `useCajaSetup().openSetup(id)`, que guarda el estado en la URL: `?setup=cuentas`, `?setup=monedas` o `?setup=contactos`. El detalle de una cuenta suma `&setupCuenta=ID`. Las rutas viejas, como `/finanzas/cuentas`, redirigen al popup.

## Estructura de `src/`

| Carpeta | Contenido |
|---|---|
| `pages/` | Contenedores de ruta |
| `finanzas/` | Dinero. Ver [Finanzas](#finanzas) |
| `propiedades/` | Formularios, detalle y cálculos (`propiedadUtils.js`) de propiedades y habitaciones |
| `propiedades/contratos/` | Contratos, cuotas, estado de cobro y sus reglas (`contratoUtils.js`) |
| `propiedades/inquilinos/` | Inquilinos |
| `inventario/` | Listas y tarjetas de inventario |
| `hub/` | Piezas y registro de las tarjetas. Ver [Hub](#hub) |
| `toolbar/` | Barra superior, popups e historial |
| `undo/` | Deshacer |
| `navigation/` | Tarjetas de una rama, conteos y layout de página |
| `toolbarConfig.js` | Registra las barras de Caja en Shared |

Cada dominio (`finanzas/`, `propiedades/`, `inventario/`) tiene sus tarjetas en `hub/`.

## Finanzas

Todo está en `src/finanzas/`.

| Ruta | Contenido |
|---|---|
| `FinanzasSectionNav.jsx` | Tarjetas del hub |
| `finanzasSectionMeta.js` | Textos, acentos y endpoints de conteo (`FINANZAS_STATS_ENDPOINTS`) |
| `finanzasDeepLink.js`, `useFinanzasBranch.js` | Rutas y rama activa (finanzas, propiedades o inventario) |
| `SetupPageDialog.jsx` | Ventana de los popups |
| `hub/` | Tarjetas, bloques de saldo (`HubBalance*.jsx`) y período compartido (`finanzasHubPeriod.jsx`) |
| `transacciones/` | Tabla, formulario, filtros, flujo visual y avisos de Mercado Pago |
| `cuentas/` | Popup de cuentas, detalle, saldos y resúmenes |
| `monedas/` | Popup de monedas y widgets compartidos |
| `contactos/` | Popup de contactos: edición y fusión |
| `recurrente/` | Formulario de transacciones recurrentes |
| `inversiones/`, `dolares/`, `creditos/` | Resúmenes de sus páginas |
| `conexiones/` | Conexión con Mercado Pago (configuración, cliente de la API, `useMercadoPago.js`) y botones de otras billeteras |

- **Saldos:** los calcula el backend. `useSaldosCuenta.js` los pide y `tiposCuentaSaldos.js` define qué bloques muestra cada tipo de cuenta.
- **Cuenta del hub:** la elige `useCuentaMostrada.js`; hoy es la de Mercado Pago.
- **Widgets de monedas:** `MonedasCarousel`, `MonedaTile` y `normalizeMoneda` también se usan en propiedades. Importarlos desde `finanzas/monedas`, sin duplicarlos.

## Propiedades y contratos

`src/propiedades/` tiene los formularios y el detalle de propiedades y habitaciones, con los contratos y los inquilinos en sus carpetas.

**Cuotas de un contrato:**

- `CuotasContext` (`propiedades/contratos/CuotasContext.jsx`) las genera a partir de las fechas y el precio total.
- La cantidad de meses sale de `calcularMesesEntreFechas` (`propiedades/contratos/contratoUtils.js`), que cuenta el primer y el último mes.
- Una cuota está `PAGADO`, `PENDIENTE` o `VENCIDA`.
- Editar una cuota solo cambia la pantalla. Se guarda al enviar el formulario del contrato o desde su estado de cobro (`EstadoFinanzasContrato.jsx`), siempre en el campo `cuotasMensuales` de `PUT /api/contratos/:id`.

## Hub

Las tarjetas de Finanzas, Propiedades e Inventario comparten piezas y un registro, en `src/hub/`.

| Necesito | Usar |
|---|---|
| Tarjeta | `CajaHubSectionCard` desde `@/hub` |
| Lista con «Ver más» | `HubItemsPreview` y `useHubPreviewSlice` |
| Fila | `HubRow` |
| Carrusel | `hubCarouselSx` y las tarjetas del dominio |
| Métricas | `HubMetricsRow` y `MetricChip` |
| Contenido propio | Cualquier componente dentro de `CajaHubSectionCard` |

Estilos:

- **Comunes a las apps:** `@shared/styles/hubSectionStyles`.
- **Chips, filas y carruseles:** `hub/styles/cajaHubChipStyles`.
- **Propiedades y switch compacto:** `hub/styles/cajaPropiedadHubStyles`.
- **No usar en código nuevo:** `hub/styles/cajaHubSectionStyles`, que solo reexporta los de Shared.

### Agregar una sección

1. **Menú:** agregar la página en `apps/shared/navigation/menuStructure.js`, dentro de su rama.
2. **Componente:** crear la tarjeta en `finanzas/hub/`, `propiedades/hub/` o `inventario/hub/`:

```jsx
import { CajaHubSectionCard, HubItemsPreview } from '@/hub';

export default function EjemploHubSection() {
  const { items, loading } = useEjemploData();
  return (
    <CajaHubSectionCard title="..." iconKey="..." path="...">
      <HubItemsPreview loading={loading} items={items} emptyLabel="Sin datos" />
    </CajaHubSectionCard>
  );
}
```

3. **Registro:** en `hub/config/cajaHubBranchConfig.js`, asociar el id de la página con la tarjeta en `hubSectionCards`. Para ocultarla sin borrarla, sumar el id a `hubExcludePageIds`.
4. **Ruta:** agregarla en `routes.jsx`, que también usa [la app única](../unificada/README.md), y revisar el destino de «atrás».
5. **Opcional:** textos en el `*SectionMeta.js` de la rama, y un endpoint de conteo si la tarjeta no tiene componente propio.

Importar `getCajaHubBranchConfig` desde `@/hub/config/cajaHubBranchConfig`, no desde `@/hub`: evita una dependencia circular.

## Datos

| Dominio | API |
|---|---|
| Finanzas | `/api/transacciones`, `/api/transaccionesrecurrentes`, `/api/cuentas`, `/api/monedas`, `/api/contactos` |
| Mercado Pago | `/api/bankconnections`. Ver [la integración](../backend/docs/README-mercado-pago.md) |
| Propiedades | `/api/propiedades`, `/api/habitaciones`, `/api/contratos`, `/api/inquilinos` |
| Inventario | `/api/inventarios` |

- Los botones de Ualá, Wise y Google Wallet son marcadores de posición: todavía no conectan nada.
- Al guardar un movimiento desde el hub se emite el evento `transaccionesRefreshed`.
- El botón **+** de la barra emite `headerAddButtonClicked`, con el tipo en `detail.type`.

## Deshacer

El botón aparece en la barra y en los popups cuando hay algo para deshacer. Muestra cuántas acciones quedan (hasta 50) y se conserva al recargar.

- **Registro:** `undo/cajaUndoClient.js` anota cada cambio que pasa por `clienteAxios`, desde cualquier pantalla. Antes de editar o eliminar, lee el valor anterior. Las pantallas no tienen que hacer nada.
- **Reglas:** `undo/cajaUndoPlan.js` define qué se puede deshacer y con qué campos. Una entidad o un campo nuevos se agregan ahí.
- **Reversión:** `undo/CajaUndoHost.jsx` restaura el dato y vuelve a cargar la pantalla. Al editar, solo restaura los campos que cambiaron.

No se puede deshacer:

- Eliminar o unir contactos, ni aplicar una regla a movimientos anteriores.
- Crear o eliminar movimientos recurrentes.
- Eliminar una cuenta de Mercado Pago.
- Crear un contrato que ya generó movimientos.
- Reordenar monedas, sincronizar, y ajustar saldos o préstamos.
- Crear una cuenta, si ya tiene movimientos.

Un movimiento eliminado vuelve con otro id; el resto conserva el suyo. Pruebas: `apps/backend/src/controllers/__tests__/cajaDeshacer.test.js`.

## En desarrollo

El inventario está incompleto: hoy los objetos se cargan a mano y el modelo está pensado para muebles y objetos, no para alimentos.

**Futuro: cada compra actualiza el inventario.** Cuando haya una compra en un supermercado o una tienda, Caja va a interpretar qué se compró y a agregarlo al inventario. La persona no carga nada: [Robin](../robin/README.md) lo revisa y pregunta solo lo dudoso.

Con ese inventario:

- La lista de compras, que es un hábito de Foco, se arma sola con lo que falta para las comidas de Pulso.
- El hábito se marca como hecho cuando la compra cubre la lista.
- Robin avisa solo si falta algo. Si hoy toca una comida con crema de leche y no se compró, propone comprarla o cambiar la comida.

Falta en Caja: el detalle de productos de cada compra y un inventario de consumibles (unidad, vencimiento y compra de origen). El circuito completo y lo que hay que resolver están en [Compras automáticas](../robin/README.md#compras-automáticas).
