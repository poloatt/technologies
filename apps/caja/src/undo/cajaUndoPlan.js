/**
 * Qué se puede deshacer en Caja y con qué datos. Sin React ni red: se prueba con Jest.
 *
 * `undo`: operaciones reversibles. Lo que no figura cambia otros registros además del propio
 * y no se puede revertir bien (p. ej. eliminar un contacto lo quita de sus movimientos).
 * `aliases`: nombre que espera la API → campo guardado.
 * `always`: campos que la API exige o borra si no se envían.
 * `restoreOnly`: campos que solo importan al recrear un registro eliminado.
 * `after`: campos que se envían en una segunda escritura, porque la API los recalcula en la primera.
 * `empty`: valor para vaciar un número (la API no acepta null).
 */
export const CAJA_UNDO_SCOPE = 'caja';

const ALL = ['CREATE', 'UPDATE', 'DELETE'];

export const CAJA_UNDO_ENTITIES = {
  transacciones: {
    entity: 'transaccion',
    label: 'movimiento',
    undo: ALL,
    // La API genera un id nuevo al recrearlo
    keepsId: false,
    fields: ['descripcion', 'monto', 'fecha', 'categoria', 'estado', 'tipo', 'cuenta', 'moneda', 'contrato', 'contacto'],
  },
  transaccionesrecurrentes: {
    entity: 'transaccion_recurrente',
    label: 'movimiento recurrente',
    // Crearlo puede generar movimientos en el acto
    undo: ['UPDATE'],
    fields: ['descripcion', 'monto', 'categoria', 'estado', 'tipo', 'cuenta', 'propiedad', 'origen', 'frecuencia', 'diaDelMes', 'fechaInicio', 'fechaFin'],
  },
  cuentas: {
    entity: 'cuenta',
    label: 'cuenta',
    undo: ALL,
    keepsId: true,
    fields: ['nombre', 'numero', 'tipo', 'moneda', 'multimoneda', 'saldo', 'activo'],
    always: ['moneda', 'multimoneda'],
    restoreOnly: ['orden', 'metadata'],
  },
  monedas: {
    entity: 'moneda',
    label: 'moneda',
    undo: ALL,
    keepsId: true,
    fields: ['codigo', 'nombre', 'simbolo', 'color', 'activa'],
    restoreOnly: ['usuario', 'esGlobal', 'metadata'],
  },
  contactos: {
    entity: 'contacto',
    label: 'contacto',
    undo: ['CREATE', 'UPDATE'],
    fields: ['nombre', 'tipo', 'categoriaDefault', 'categoriaIngreso', 'categoriaEgreso', 'identificadores', 'datosContacto', 'activo'],
    // La API agrega un alias al cambiar el nombre
    always: ['identificadores'],
  },
  propiedades: {
    entity: 'propiedad',
    label: 'propiedad',
    undo: ALL,
    keepsId: true,
    fields: ['alias', 'descripcion', 'direccion', 'ciudad', 'estado', 'tipo', 'metrosCuadrados', 'imagen', 'moneda', 'cuenta', 'documentos', 'googleDriveConfig'],
  },
  habitaciones: {
    entity: 'habitacion',
    label: 'habitación',
    undo: ALL,
    keepsId: true,
    fields: ['tipo', 'nombrePersonalizado', 'icono'],
    aliases: { propiedadId: 'propiedad' },
    always: ['tipo', 'nombrePersonalizado', 'propiedadId'],
  },
  inquilinos: {
    entity: 'inquilino',
    label: 'inquilino',
    undo: ALL,
    keepsId: true,
    fields: ['nombre', 'apellido', 'email', 'telefono', 'dni', 'nacionalidad', 'ocupacion', 'propiedad', 'estado', 'fechaCheckIn', 'documentos'],
  },
  contratos: {
    entity: 'contrato',
    label: 'contrato',
    undo: ALL,
    keepsId: true,
    fields: ['propiedad', 'inquilino', 'habitacion', 'cuenta', 'moneda', 'fechaInicio', 'fechaFin', 'precioTotal', 'deposito', 'tipoContrato', 'esMantenimiento', 'esPorHabitacion', 'estado', 'diaVencimiento', 'observaciones', 'documentoUrl', 'cuotasMensuales'],
    // Recrearlo sin esto perdería sus cobros programados
    restoreOnly: ['transaccionesRecurrentes'],
    // Cambiar fechas o precio regenera las cuotas y borra los pagos marcados
    after: ['cuotasMensuales'],
    empty: { precioTotal: 0, deposito: 0 },
  },
  inventarios: {
    entity: 'inventario',
    label: 'objeto',
    undo: ALL,
    keepsId: true,
    fields: ['nombre', 'descripcion', 'cantidad', 'categoria', 'estado', 'valorEstimado', 'fechaAdquisicion', 'notas'],
    aliases: { propiedadId: 'propiedad', habitacionId: 'habitacion', contenedorId: 'contenedor' },
  },
};

/** Campos que guardan una referencia: la API los devuelve completos y los espera como id. */
const REF_FIELDS = new Set(['cuenta', 'moneda', 'contrato', 'contacto', 'propiedad', 'inquilino', 'habitacion', 'contenedor', 'usuario']);
const VERBS = { CREATE: 'Crear', UPDATE: 'Editar', DELETE: 'Eliminar' };
const URL_PATTERN = /^\/?(?:api\/)?([a-z]+)(?:\/([a-f\d]{24}))?(?:\/(estado|toggle-active))?\/?$/i;

export function recordId(record) {
  const id = record?._id || record?.id;
  return id ? String(id) : null;
}

function refId(value) {
  if (Array.isArray(value)) return value.map(refId).filter(Boolean);
  if (value && typeof value === 'object') return recordId(value);
  return value || null;
}

function storedField(spec, key) {
  if (spec.aliases?.[key]) return spec.aliases[key];
  return spec.fields.includes(key) ? key : null;
}

function readField(spec, original, field) {
  const value = original?.[field];
  if (REF_FIELDS.has(field)) return refId(value);
  return value ?? spec.empty?.[field] ?? null;
}

/** Los formularios envían números como texto y fechas sin hora. */
function sameValue(previous, next) {
  const a = previous ?? '';
  const b = next ?? '';
  if (typeof a === 'object' || typeof b === 'object') return JSON.stringify(a) === JSON.stringify(b);
  if (String(a) === String(b)) return true;
  if (typeof a === 'number') return b !== '' && a === Number(b);
  return /^\d{4}-\d{2}-\d{2}T/.test(a) && new Date(a).getTime() === new Date(b).getTime();
}

/** Identifica una escritura reversible. Devuelve null si no hay que registrarla. */
export function matchCajaWrite({ method, url, data } = {}) {
  const verb = String(method || 'get').toLowerCase();
  const match = URL_PATTERN.exec(String(url || '').split('?')[0]);
  if (!match) return null;
  const [, resource, id, sub] = match;
  const spec = Object.hasOwn(CAJA_UNDO_ENTITIES, resource) ? CAJA_UNDO_ENTITIES[resource] : null;
  if (!spec) return null;

  let type = null;
  if (verb === 'post' && !id && !sub) type = 'CREATE';
  else if (verb === 'put' && id && !sub) type = 'UPDATE';
  else if (verb === 'patch' && id && sub) type = 'UPDATE';
  else if (verb === 'delete' && id && !sub) type = 'DELETE';
  if (!type || !spec.undo.includes(type)) return null;
  // Aplicar una regla a movimientos anteriores cambia muchos registros a la vez
  if (data?.aplicarRetroactivo) return null;

  const body = sub === 'toggle-active' ? { activa: undefined } : (data || {});
  return { resource, type, id: id || null, body };
}

/** Valores anteriores de los campos que se cambiaron, y solo de esos. */
export function buildUpdatePayload(resource, original, body) {
  const spec = CAJA_UNDO_ENTITIES[resource];
  const changed = Object.keys(body || {}).filter((key) => storedField(spec, key));
  if (!changed.length) return null;

  const payload = {};
  let differs = false;
  changed.forEach((key) => {
    const field = storedField(spec, key);
    payload[key] = readField(spec, original, field);
    const next = REF_FIELDS.has(field) ? refId(body[key]) : body[key];
    if (!sameValue(payload[key], next)) differs = true;
  });
  if (!differs) return null;

  [...(spec.always || []), ...(spec.after || [])].forEach((key) => {
    payload[key] = readField(spec, original, storedField(spec, key));
  });
  return payload;
}

/** Datos para volver a crear un registro eliminado. */
export function buildRestorePayload(resource, original) {
  const spec = CAJA_UNDO_ENTITIES[resource];
  const payload = {};
  [...spec.fields, ...Object.keys(spec.aliases || {}), ...(spec.restoreOnly || [])].forEach((key) => {
    const value = readField(spec, original, storedField(spec, key) || key);
    if (value !== null) payload[key] = value;
  });
  // Con el mismo id, lo que apuntaba al registro vuelve a encontrarlo
  if (spec.keepsId) payload._id = recordId(original);
  return payload;
}

function recordName(record) {
  const name = record?.alias || record?.descripcion || record?.nombre || record?.tipo || '';
  return String(name).trim().slice(0, 60);
}

/** Arma la acción para el historial, o null si no hay nada que revertir. */
export function buildUndoAction({ write, original, result }) {
  const { resource, type, body } = write;
  const spec = CAJA_UNDO_ENTITIES[resource];
  const id = write.id || recordId(result);
  if (!id) return null;

  // Este contrato ya generó movimientos: quitarlo los dejaría sueltos
  if (type === 'CREATE' && result?.transaccionesRecurrentes?.length) return null;

  let payload = null;
  if (type !== 'CREATE') {
    if (!original) return null;
    // Borrar una cuenta de Mercado Pago pierde datos de conexión que no se pueden recrear
    if (type === 'DELETE' && resource === 'cuentas' && original.tipo === 'MERCADO_PAGO') return null;
    payload = type === 'UPDATE'
      ? buildUpdatePayload(resource, original, body)
      : buildRestorePayload(resource, original);
    if (!payload) return null;
  }

  const name = recordName(original || result || body);
  return {
    type,
    entity: spec.entity,
    entityId: id,
    scope: CAJA_UNDO_SCOPE,
    resource,
    data: null,
    originalData: payload,
    description: `${VERBS[type]} ${spec.label}${name ? ` «${name}»` : ''}`,
  };
}
