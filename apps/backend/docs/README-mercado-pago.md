# README Mercado Pago

Cómo Caja conecta una cuenta de Mercado Pago (Argentina) e importa sus movimientos. Es la única guía de esta integración.

- **Entenderla:** [Conexión](#conexión-oauth) · [Qué se importa](#qué-se-importa) · [Cuándo se sincroniza](#cuándo-se-sincroniza) · [Saldo inicial y control](#saldo-inicial-y-control)
- **Tocar el código:** [Piezas](#piezas) · [Rutas](#rutas) · [Variables de entorno](#variables-de-entorno)
- **Resolver problemas:** [Validar el reporte](#validar-el-reporte-de-movimientos) · [Scripts](#scripts)
- **A futuro:** [Open Finance Argentina](#open-finance-argentina-sfa)

## Piezas

| Archivo | Responsabilidad |
|---|---|
| `apps/backend/src/routes/bankConnectionRoutes.js` | Rutas, autenticación y límites de peticiones |
| `apps/backend/src/controllers/bankConnectionController.js` | OAuth, sincronización manual, CSV y saldo real |
| `apps/backend/src/oauth/mercadoPagoOAuth.js` | URL de autorización, PKCE e intercambio y renovación de tokens |
| `apps/backend/src/services/bankSyncService.js` | Sincronización de una conexión |
| `apps/backend/src/services/bankSyncScheduler.js` | Tareas programadas |
| `apps/backend/src/services/adapters/mercadoPagoAdapter.js` | Llamadas a la API: pagos, movimientos y saldo |
| `apps/backend/src/services/mercadoPagoReportService.js` | Reporte Account Money (`settlement_report`) |
| `apps/backend/src/services/mercadoPagoCsvParser.js` | Lectura del CSV, descargado o importado a mano |
| `apps/backend/src/services/mercadoPagoCargaInicial.js` | Primera carga: lo reciente y luego todo el historial |
| `apps/backend/src/services/mercadoPagoRetiros.js` | Cobertura y conciliación de las salidas a CBU |
| `apps/backend/src/services/mercadoPagoControl.js` | Avisos de saldos negativos y movimientos repetidos |
| `apps/backend/src/services/mercadoPagoAnclaService.js` | Compara el libro con un saldo real cargado a mano |
| `apps/backend/src/services/mercadoPagoUsdActivity.js` | Importa la actividad en dólares desde texto copiado |
| `apps/backend/src/services/saldos/` | Saldos, saldo inicial, reservas, préstamos y devoluciones |
| `apps/caja/src/finanzas/conexiones/` | Botón de conexión y diálogos de sincronización |

## Conexión (OAuth)

1. Caja pide `GET /api/bankconnections/mercadopago/auth-url`. El backend guarda en la sesión el `state`, la `redirect_uri` y el verificador PKCE.
2. La persona autoriza en Mercado Pago con los permisos `read offline_access`.
3. Mercado Pago vuelve a `/mercadopago/callback` y Caja envía el código a `POST /api/bankconnections/mercadopago/callback`.
4. El backend valida el `state`, obtiene los tokens, crea o actualiza la `Cuenta` y la `BankConnection`, y responde.
5. La importación sigue en segundo plano.

La URL de retorno en producción es `https://caja.attadia.com/mercadopago/callback` (`apps/caja/src/finanzas/conexiones/mercadopagoConfig.js`) y tiene que coincidir exactamente con la registrada en el panel de Mercado Pago.

Los tokens se guardan cifrados con AES-256-CBC y un IV aleatorio, usando `ENCRYPTION_KEY`. Una conexión con el formato de cifrado anterior no se puede leer: hay que reconectar la cuenta.

## Qué se importa

| Fuente | Aporta | `origen.tipo` |
|---|---|---|
| API de pagos | Pagos y cobros | `MERCADOPAGO_PAGO` |
| `settlement_report` | Movimientos de la cuenta y salidas a CBU | `MERCADOPAGO_MOVIMIENTO` |
| `account/movements/search` y variantes | Transferencias y retiros que no siempre aparecen en pagos | `MERCADOPAGO_MOVIMIENTO` |

El reporte es asíncrono y tiene un cupo diario. Si no está listo o se agotó el cupo, la conexión queda como sincronización parcial y se completa en otra corrida.

La API de saldo de Mercado Pago responde 403. Por eso los saldos se calculan desde los movimientos.

## Cuándo se sincroniza

- **Primera carga:** una conexión nueva trae lo reciente y después todo el historial hacia atrás. Se retoma sola cada 5 minutos si quedó esperando.
- **Automática:** todos los días a las 6:00, hora de Argentina. Hay corridas adicionales los domingos a las 2:00 y el día 1 a las 3:00.
- **Manual:** `POST /api/bankconnections/sync/:id`. Con `{ "mode": "historial", "since": "AAAA-MM-DD" }` recorre el historial; sin eso, trae la ventana reciente.

La ventana reciente es de 90 días (`MP_SYNC_DAYS`). En desarrollo el planificador está apagado; se activa con `BANK_SYNC_DEV=1`.

## Saldo inicial y control

- **Saldo inicial:** al terminar la carga se estima el mínimo necesario para que la cuenta nunca haya quedado en negativo. Si la persona confirma su saldo real, se ajusta a ese número.
- **Control:** después de cada sincronización se buscan saldos negativos y movimientos repetidos. Se avisan en pantalla; no se corrigen solos.
- **Préstamos:** Mercado Pago no informa el interés, así que el total a devolver se carga a mano.

Los movimientos sincronizados no se pueden borrar. Solo se les cambia la categoría o el contacto.

## Rutas

Todas cuelgan de `/api/bankconnections` y requieren sesión.

| Método y ruta | Uso |
|---|---|
| `GET /mercadopago/auth-url` | Iniciar la conexión |
| `POST /mercadopago/callback` | Completar la conexión |
| `POST /sync/:id` | Sincronizar una conexión |
| `POST /sync-all` | Sincronizar todas las del usuario |
| `POST /mercadopago/importar-csv/:conexionId` | Importar un CSV de "Dinero en cuenta" |
| `PUT /mercadopago/saldo-real/:conexionId` | Confirmar el saldo real |
| `PUT /mercadopago/ancla/:conexionId` | Fijar el saldo real de un día |
| `PUT /mercadopago/control/:conexionId` | Resolver un aviso del control |
| `GET /mercadopago/datos-completos/:conexionId` | Datos completos de la cuenta |
| `POST /mercadopago/procesar-datos/:conexionId` | Procesar esos datos |
| `GET /mercadopago/sfa-status` | Estado de Open Finance |
| `POST /:id/verify` | Verificar una conexión |

`POST /pagos/prueba`, `/pagos/diagnostico` y `/mercadopago/probar-token` son de diagnóstico: solo en desarrollo o para administradores.

Límites por IP: 10 peticiones por minuto en las rutas de Mercado Pago y 5 sincronizaciones cada 5 minutos.

## Variables de entorno

| Variable | Defecto | Uso |
|---|---|---|
| `MERCADOPAGO_CLIENT_ID`, `MERCADOPAGO_CLIENT_SECRET` | — | Credenciales OAuth |
| `ENCRYPTION_KEY` | valor inseguro | Cifrado de tokens. Obligatoria en producción |
| `MERCADOPAGO_ACCESS_TOKEN` | — | Solo rutas y scripts de diagnóstico |
| `MP_SYNC_DAYS` | 90 | Días de la ventana reciente |
| `BANK_SYNC_DEV` | apagado | Activa el planificador en desarrollo |
| `MP_SETTLEMENT_REUSE_MAX_AGE_MS`, `MP_SYNC_RAPIDO_REUSE_MAX_AGE_MS` | ver código | Antigüedad máxima de un reporte para reutilizarlo |
| `MP_SETTLEMENT_POLL_INTERVAL_MS` | 3000 | Espera entre consultas del reporte |
| `MP_SETTLEMENT_MAX_POLL_ATTEMPTS` | 40 | Consultas antes de dejarlo pendiente (unos 2 minutos) |
| `MP_SETTLEMENT_PENDING_MAX_AGE_MS` | 259200000 | Vuelve a pedir un reporte pendiente después de 72 horas |
| `MP_RELEASE_VALIDACION` | apagado | `true`: valida retiros con el reporte de liberaciones |
| `MP_ACTIVITIES_WITHDRAW` | apagado | `true`: agrega el CBU destino desde otro reporte |
| `OPEN_FINANCE_SFA_ENABLED` | apagado | Ver [Open Finance](#open-finance-argentina-sfa) |

## Validar el reporte de movimientos

Sirve para comprobar que `settlement_report` funciona con una cuenta personal argentina. Hace falta un token OAuth de usuario con permisos `read offline_access`, que se obtiene con `test-mercadopago-oauth.js` o reconectando la cuenta en Caja.

```bash
# Diagnóstico rápido, unos 30 segundos
MERCADOPAGO_ACCESS_TOKEN=APP_USR-... node apps/backend/scripts/test-mercadopago-sync.js

# Completo, unos 2 minutos: espera el reporte y descarga el CSV
MERCADOPAGO_ACCESS_TOKEN=APP_USR-... node apps/backend/scripts/test-mercadopago-sync.js --full
```

| Paso | Endpoint | Resultado esperado |
|---|---|---|
| 1 | `GET /users/me` | 200, `country_id: AR` |
| 2 | `POST /v1/account/settlement_report/config` | 200, 201 o 409 si ya existe |
| 3 | `POST /v1/account/settlement_report` | 202: se genera aparte |
| 4 | `GET /v1/account/settlement_report/list` | 200, lista de reportes |
| 5 | `GET /v1/account/settlement_report/{file}` | CSV con movimientos |

**Si la API falla de forma persistente:** descargar el CSV "Dinero en cuenta" desde Mercado Pago e importarlo en Caja con «Importar CSV de Mercado Pago», en las acciones de la cuenta. No leer los emails de Mercado Pago: traen los mismos datos, son frágiles y van contra sus términos.

## Scripts

Están en `apps/backend/scripts/`.

| Script | Uso | Escribe en la base |
|---|---|---|
| `test-mercadopago-sync.js` | Diagnóstico de la API | No |
| `test-mercadopago-oauth.js` | Diagnóstico de la conexión y sus permisos | No |
| `test-mercadopago-p2p.js` | Diagnóstico de transferencias | No |
| `mp-audit-retiros.js` | Lista salidas a CBU faltantes | No |
| `inspect-mp-reserva-pagos.js` | Muestra pagos hechos con la reserva | No |
| `spike-mp-release-report.js` | Prueba del reporte de liberaciones | Ver el encabezado |
| `import-mp-usd-activity.js` | Importa la actividad en dólares | Sí, salvo con `--dry-run` |
| `backfill-mp-ledger-kinds.js` | Reclasifica inversiones y reservas | Sí, salvo con `--dry-run` |
| `relabel-mp-descriptions.js` | Corrige descripciones antiguas | Sí, salvo con `--dry-run` |

## Open Finance Argentina (SFA)

El BCRA prepara el Sistema de Finanzas Abiertas (Decreto 353/2025), que permitiría leer cuentas, saldos y movimientos con el consentimiento de la persona. **Todavía no está integrado.** El estado que sigue es de junio de 2026: conviene revisarlo antes de decidir algo.

`GET /api/bankconnections/mercadopago/sfa-status` devuelve el estado conocido, escrito a mano en `apps/backend/src/services/sfaMonitorService.js`. `OPEN_FINANCE_SFA_ENABLED=true` solo cambia lo que informa esa ruta.

Empezar cuando se cumplan las tres condiciones:

1. El BCRA publica la especificación 1.0 de la API.
2. Attadia puede registrarse como participante.
3. Mercado Pago ofrece los endpoints en un entorno de prueba.

Entonces faltaría diseñar el consentimiento y su revocación, agregar el tipo `OPEN_FINANCE_SFA` a `BankConnection` (con el id y el estado del consentimiento) y reemplazar los reportes CSV por las nuevas APIs.

## Referencias

- [Account Money Report API](https://www.mercadopago.com.ar/developers/es/docs/reports/account-money/api)
- [Open Finance Brasil, API de cuentas](https://openfinancebrasil.atlassian.net/wiki/spaces/OF/pages/17371899/), como modelo de lo que podría publicar el BCRA
