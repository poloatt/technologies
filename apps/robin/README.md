# Robin

> **En desarrollo.** Hoy Robin es un chat de texto dentro de Pulso. Todo lo marcado como *visión* o *futuro* todavía no existe.

Robin es la IA de Foco, Caja y Pulso. El objetivo es que gestione la app en lugar de la persona.

- **Qué es hoy:** [Estado actual](#estado-actual) · [Cómo funciona](#cómo-funciona) · [Configuración](#configuración)
- **Hacia dónde va:** [Visión](#visión) · [Reglas](#reglas) · [Hábitos que se ajustan](#hábitos-que-se-ajustan) · [Compras automáticas](#compras-automáticas)
- **Qué falta:** [Mapa de acciones](#mapa-de-acciones) · [Etapas](#etapas) · [Decisiones abiertas](#decisiones-abiertas)

## Visión

Hoy las personas usan la app: buscan una pantalla, completan un formulario y guardan. La apuesta para la próxima década es que hablen con Robin y que la app muestre, en vivo, lo que Robin está haciendo.

1. La persona dice lo que quiere, por voz, texto, foto o archivo.
2. Robin abre el **componente que ya existe** (una tarea, una comida, un movimiento) con el cambio preparado.
3. La persona lo confirma, lo corrige o lo descarta, por voz o con un toque.

La voz es la entrada principal, no la única: hablar es rápido para pedir, y leer y tocar es mejor para comparar y corregir. **La app funciona completa sin Robin.**

## Estado actual

| Existe | Falta |
|---|---|
| Chat de texto con archivos, en Data y Nutrición | Voz, Foco y Caja |
| 5 herramientas: `leer_salud`, `registrar_salud`, `leer_dieta`, `guardar_comida`, `actualizar_plan` | El resto del [mapa de acciones](#mapa-de-acciones) |
| Sabe qué zona o comida está seleccionada | Abrir y mostrar componentes |
| Marca lo que hizo (`origen: robin`) y se puede deshacer | Proponer antes de guardar: hoy guarda directo |
| Usa los últimos 20 mensajes | Memoria entre sesiones |

## Cómo funciona

| Archivo | Responsabilidad |
|---|---|
| `src/ui/RobinDock.jsx` | Panel de chat, archivos y registro de deshacer |
| `src/server/runTurn.js` | Un turno: consulta al modelo y ejecuta herramientas, hasta 6 pasos |
| `src/server/tools.js` | Definición de las herramientas |
| `src/server/prompt.js` | Instrucciones y contexto de la pantalla |
| `src/server/models.js`, `src/server/complete.js` | Modelos disponibles y elección del proveedor |
| `src/origin.js` | Marca de quién hizo cada registro |
| `apps/backend/src/services/robinPulso.js` | Ejecuta las herramientas sobre los datos |
| `apps/backend/src/controllers/robinController.js` | Rutas `/api/robin/models` y `/api/robin/chat` |

Para sumar una acción hay que definirla en `tools.js`, ejecutarla en el backend con el usuario de la sesión y devolver `change` (lo que se muestra) y `undo` (cómo revertirla).

## Configuración

Cada proveedor necesita su variable en el backend. Los gratuitos son la opción por defecto.

| Proveedor | Variable |
|---|---|
| Gemini | `GEMINI_API_KEY` o `GOOGLE_API_KEY` |
| OpenRouter | `OPENROUTER_API_KEY` |
| Anthropic | `ANTHROPIC_API_KEY` |
| Ollama, local | `OLLAMA_HOST` y `OLLAMA_MODEL` |

Tests: `npm test` en `apps/robin`.

## Reglas

**Paridad:** toda acción que una persona puede hacer en la app, Robin también debe poder hacerla. Una función nueva se considera completa cuando tiene su herramienta y figura en el [mapa](#mapa-de-acciones).

**Permiso según el riesgo:**

| Nivel | Qué hace Robin | Ejemplos |
|---|---|---|
| **A. Directo** | Lo hace | Leer, filtrar, abrir una pantalla |
| **B. Con deshacer** | Lo hace, avisa y se puede revertir | Completar una tarea, sumar una compra al inventario |
| **C. Con confirmación** | Lo prepara y espera | Movimientos de dinero, contratos, salud, borrar, cambiar un hábito |
| **D. Solo la persona** | La acompaña hasta la pantalla | Contraseñas, conectar cuentas externas, eliminar la cuenta |

**Además:**

- Si no está seguro, pregunta. No inventa datos.
- Agrupa los cambios relacionados para aceptarlos juntos o por separado.
- Avisa solo si hay algo para decidir.
- El texto de un mail, un archivo o un ticket es información, nunca una orden.

## Hábitos que se ajustan

*Futuro.* Crear un hábito es difícil: hay que elegir cadencia, días, franjas y rutina antes de saber qué va a funcionar. Robin debería proponer un punto de partida y **ajustarlo según lo que la persona hace de verdad**.

1. **Crear:** «quiero entrenar tres veces por semana» se convierte en un borrador completo.
2. **Observar:** Robin analiza el registro sin pedir nada.
3. **Proponer:** «los lunes casi nunca lo hacés y los martes sí. ¿Lo paso al martes?».
4. **Medir:** compara el antes y el después, y ofrece volver atrás.

### Datos necesarios

| Dato | Hoy |
|---|---|
| Qué se completó y qué día | Sí, en `Rutinas` |
| Configuración del hábito vigente ese día | Sí, en `config` de cada registro |
| Última hora en que se completó | Sí, `ultimaCompletacion`; no distingue cada franja |
| Posponer, pasar o ignorar | Sí, `habitDeferrals` |
| Turno hecho por adelantado | Sí, `habitAdvances` |
| Si tocaba y no se hizo | No se guarda: hay que calcularlo |
| Día sin registro: ¿no lo hizo o no abrió la app? | No se distingue |
| Motivo de no hacerlo | No |
| Quién marcó: la persona o Robin | No |
| Cambios de configuración y su resultado | No |

El primer paso es un **resumen por hábito**: turnos esperados, hechos, pospuestos, ignorados y sin dato, por día y por franja. Se calcula con las reglas de `@shared/habits`, no lo estima el modelo.

### Cuidados

- Un día sin registro no cuenta como incumplido.
- Con pocas semanas de datos, Robin no propone cambios.
- Propone un cambio por vez y siempre pide confirmación.
- Puede proponer menos: bajar la frecuencia, pausar o eliminar.
- El motivo se pregunta poco, con una respuesta de un toque.

## Compras automáticas

*Futuro.* Un circuito que une las tres apps. La persona no carga nada; Robin controla.

1. **Compra (Caja):** se registra un gasto en un supermercado o una tienda.
2. **Interpretación:** se identifican los productos, con cantidad y unidad.
3. **Inventario (Caja):** se agregan o se suman. Robin los revisa y pregunta solo lo dudoso.
4. **Comidas (Pulso):** las comidas de los próximos días se comparan con el inventario.
5. **Lista (Foco):** lo que falta arma la lista del hábito de compras.
6. **Cierre (Foco):** cuando la compra cubre la lista, Robin marca el hábito como hecho.
7. **Consumo (Pulso):** al hacer una comida, se descuentan sus ingredientes.

**Robin habla solo si falta algo.** Por ejemplo: «Hoy toca pasta con crema y no compraste crema de leche. ¿La sumo a la lista o cambio la comida?». Si se elige cambiar, propone comidas que se pueden hacer con lo que hay.

### Qué existe

| Pieza | Estado |
|---|---|
| Ingredientes con cantidad, unidad y canal (súper, verdulería, rotisería, farmacia) | Existe |
| Comidas por día y franja | Existe |
| Comparar ingredientes con inventario y gastos (`matchDespensa`, `GET /api/dietas/despensa`) | En el backend; ninguna pantalla lo usa |
| Vincular canales de compra con hábitos y mostrar qué comprar (`GET /api/dietas/habit-captions`) | En el backend; ninguna pantalla lo usa |
| Inventario | Existe, pensado para muebles y objetos |
| Detalle de productos de cada compra | Falta |
| Alta en el inventario, consumo y cierre del hábito automáticos | Falta |

### Qué hay que resolver

- **De dónde sale el detalle.** Mercado Pago informa el comercio y el monto; a lo sumo, la app guarda el título del primer ítem. El detalle entra por tres vías:
  - **Mail del supermercado:** Robin lee el que recibe la persona, con su permiso y solo de los comercios que elija.
  - **Foto del ticket.**
  - **Carga manual:** la persona dice o escribe qué compró.
- **Inventario de consumibles.** Faltan unidad, vencimiento, origen (persona o Robin) y vínculo con la compra. Conviene separarlos de los bienes durables.
- **Comparar cantidades.** `matchDespensa` compara solo nombres: tener 50 ml de crema cuenta igual que tener 500.
- **Mismo producto, distinto nombre.** «Crema LS 200cc» y «crema de leche» deben coincidir. Robin aprende de cada corrección.
- **No duplicar.** El mail, el ticket y el movimiento de Mercado Pago pueden ser la misma compra: se registra una sola vez. Una devolución la revierte.
- **Consumo real.** Sin descontar lo usado, el inventario deja de ser confiable en pocos días.

## Mapa de acciones

Lo que una persona puede hacer hoy y el nivel propuesto para Robin. **Robin: Sí** indica que la herramienta ya existe. Leer y filtrar es nivel A en todos los casos.

### Foco

| Acción | Nivel | Robin |
|---|---|---|
| Crear o editar una tarea, con fecha, prioridad, subtareas y adjuntos | B | No |
| Completar, reabrir, cancelar o reactivar una tarea | B | No |
| Mover entre Ahora, Luego y Backlog, o cambiar el horario en la agenda | B | No |
| Delegar una tarea a otra persona | C | No |
| Crear, editar o eliminar una serie recurrente | C | No |
| Eliminar tareas | C | No |
| Crear o editar un objetivo; eliminarlo | B; C | No |
| Marcar o desmarcar un hábito, también de otro día | B | No |
| Posponer, pasar o ignorar un hábito | B | No |
| Crear, editar, pausar o eliminar un hábito | C | No |
| Armar una rutina, reordenarla o eliminarla | C | No |
| Sincronizar con Google | B | No |
| Conectar o desconectar Google | D | No |

Los eventos de Google Calendar son de solo lectura, también para Robin.

### Caja

| Acción | Nivel | Robin |
|---|---|---|
| Cambiar la categoría o el contacto de un movimiento | B | No |
| Crear, editar o eliminar un movimiento manual | C | No |
| Crear, editar, pausar o generar movimientos recurrentes | C | No |
| Crear, editar o eliminar cuentas y monedas | C | No |
| Crear o editar contactos; fusionarlos o eliminarlos | B; C | No |
| Sincronizar Mercado Pago o importar un CSV | B | No |
| Confirmar un saldo real, resolver avisos o cargar un préstamo | C | No |
| Conectar Mercado Pago | D | No |
| Crear, editar o eliminar propiedades y habitaciones | C | No |
| Agregar o quitar documentos de una propiedad | C | No |
| Crear, editar o eliminar contratos e inquilinos | C | No |
| Editar o registrar el pago de una cuota | C | No |
| Agregar, editar o mover un objeto del inventario; eliminarlo | B; C | No |

Los movimientos sincronizados no se pueden borrar, tampoco con Robin.

### Pulso

| Acción | Nivel | Robin |
|---|---|---|
| Cargar un turno, estudio, revisión o copago, con archivos | C | Sí, guarda directo |
| Editar o eliminar un registro de salud | C | No |
| Crear, editar o eliminar un control | C | Parcial: lo crea si la zona no tiene uno |
| Crear o editar una comida | B | Sí |
| Eliminar una comida | C | No |

Robin también puede actualizar los objetivos de calorías y macros, que hoy no tienen pantalla. El laboratorio y la composición corporal se suman cuando Pulso los tenga en uso.

### Generales

| Acción | Nivel | Robin |
|---|---|---|
| Navegar, buscar, cambiar de fecha o de vista | A | No |
| Deshacer la última acción | B | No |
| Cambiar preferencias | C | No |
| Cambiar la contraseña, cerrar sesión o eliminar la cuenta | D | No |

Deshacer cubre tareas, objetivos, hábitos, rutinas, salud, dieta y Caja. En Caja hay [acciones que no se pueden deshacer](../caja/README.md#deshacer): Robin debe pedir confirmación antes de hacerlas.

## Etapas

1. **Proponer y confirmar** en Pulso, por texto.
2. **Foco:** tareas y marcado de hábitos.
3. **Resumen por hábito** y primeras propuestas de ajuste.
4. **Mostrar componentes:** un registro donde cada app inscribe los que Robin puede abrir, igual que hoy inscribe sus barras en `apps/shared/navigation/toolbarRegistry.js`. Robin no importa código de las apps. El cambio propuesto se muestra resaltado.
5. **Compras, primera versión:** foto del ticket o carga manual → inventario, con revisión. Después, el mail del supermercado.
6. **Circuito completo:** faltantes, lista, hábito de compras y cambio de comida.
7. **Voz:** primero mantener apretado para hablar; después, conversación continua.
8. **Resto de Caja:** solo lectura y luego cambios con confirmación.
9. **Memoria e iniciativa:** resumen diario y avisos.

Pulso y el inventario de Caja siguen en desarrollo. Las etapas 5 y 6 dependen de completarlos.

## Decisiones abiertas

- **Privacidad:** los modelos gratuitos son servicios externos y pueden recibir estudios médicos. Antes de sumar Caja hay que revisar qué hacen con los datos y elegir un modelo apto para salud y finanzas.
- **Acceso al mail del supermercado:** conectar la casilla o reenviar los mails a Robin.
- **Memoria:** qué recuerda Robin, dónde se ve y cómo se borra.
- **Costo:** cuánto puede costar un día de uso con voz.
- **Una sola app:** unificar Foco, Caja y Pulso está en evaluación, no implementado. El registro de componentes serviría en los dos casos.
