import mongoose from 'mongoose';
import { createSchema, commonFields } from './BaseSchema.js';
import { buildSerieOccurrenceKey, findSerieOccurrenceOn } from '../utils/recurrenceUtils.js';
import { resolveCompletionDate } from '../utils/taskCompletionDate.js';

const subtareaSchema = new mongoose.Schema({
  titulo: {
    type: String,
    required: true,
    trim: true
  },
  completada: {
    type: Boolean,
    default: false
  },
  // @deprecated Subtareas viven en el campo notes de la tarea padre en Google Tasks (no como Tasks hijas).
  googleTaskId: {
    type: String,
    default: null
  },
  lastSyncDate: {
    type: Date,
    default: null
  },
  ...commonFields
});

const tareaSchema = createSchema({
  titulo: {
    type: String,
    required: true,
    trim: true
  },
  descripcion: {
    type: String,
    trim: true
  },
  estado: {
    type: String,
    enum: ['PENDIENTE', 'EN_PROGRESO', 'COMPLETADA', 'CANCELADA'],
    default: 'PENDIENTE'
  },
  tipo: {
    type: String,
    enum: ['TAREA', 'EVENTO'],
    default: 'TAREA',
  },
  /** `null`, sin vencimiento: está en el backlog, se hará pero sin fecha. Ausente: hoy. */
  fechaInicio: {
    type: Date,
    default: Date.now,
    validate: {
      validator: function(value) {
        return value === null || (value instanceof Date && !isNaN(value));
      },
      message: 'La fecha de inicio debe ser una fecha válida'
    }
  },
  fechaFin: {
    type: Date,
    validate: {
      validator: function(value) {
        return !value || (value instanceof Date && !isNaN(value));
      },
      message: 'La fecha de fin debe ser una fecha válida'
    }
  },
  fechaVencimiento: {
    type: Date,
    validate: {
      validator: function(value) {
        return !value || (value instanceof Date && !isNaN(value));
      },
      message: 'La fecha de vencimiento debe ser una fecha válida'
    }
  },
  subtareas: [subtareaSchema],
  objetivo: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Objetivos',
    required: false
  },
  serieId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'TareaSeries',
    default: null,
  },
  esExcepcionSerie: {
    type: Boolean,
    default: false,
  },
  /**
   * Turno que ocupa esta fila en su serie (serieId|YYYY-MM-DD). No cambia al mover o cancelar:
   * el índice único impide que dos procesos creen el mismo turno.
   */
  serieOcurrencia: String,
  /** Fechas due históricas vistas en sync (Google solo expone la actual). */
  googleDueHistory: [{
    type: Date,
  }],
  usuario: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Users',
    required: true
  },
  /** Creador + co-owners (Delegar agrega usuarios aquí; `usuario` permanece el creador). */
  owners: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Users',
  }],
  prioridad: {
    type: String,
    enum: ['BAJA', 'ALTA'],
    default: 'BAJA'
  },
  completada: {
    type: Boolean,
    default: false
  },
  /** Cuándo se completó. Las completadas antes de existir este campo no lo tienen. */
  completadaEn: {
    type: Date,
    default: null
  },
  /** Cuándo la canceló el usuario. Las que cancela la sincronización con Google no lo tienen. */
  canceladaEn: {
    type: Date,
    default: null
  },
  archivos: [{
    nombre: String,
    url: String,
    tipo: String
  }],
  orden: {
    type: Number,
    default: 0
  },
  // Mixed: evita ConflictingUpdateOperators al $set del subdoc vs paths dotted
  // que Mongoose genera al castear Nested schemas en findOneAndUpdate.
  googleTasksSync: {
    type: mongoose.Schema.Types.Mixed,
    default: () => ({
      enabled: false,
      syncStatus: 'pending',
      needsSync: false,
      hasTimedSchedule: false,
      localVersion: 1,
    }),
  },
  googleCalendarSync: {
    googleEventId: String,
    googleCalendarId: String,
    etag: String,
    htmlLink: String,
    /** true cuando el evento en Google es date-only (all-day). */
    allDay: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: ['confirmed', 'tentative', 'cancelled'],
      default: 'confirmed',
    },
    eventType: {
      type: String,
      default: 'default',
    },
    /** Label/categoría de Google Calendar (feature Labels: Estudio, Salud, …). */
    eventLabelId: String,
    eventLabelName: String,
    /** colorId legacy de la palette fija de Google (1–11). */
    colorId: String,
    /** Hex resuelto para pintar el bloque en Agenda. */
    backgroundColor: String,
    lastSyncDate: Date,
  },
  /** Etiqueta de dominio (p. ej. salud, proyectada desde Pulso). */
  etiqueta: {
    type: String,
    default: null,
  },
  pulsoRef: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'SaludItem',
    default: null,
  },
  ...commonFields
});

// Middleware para inicializar Google Tasks sync en tareas nuevas
tareaSchema.pre('save', function(next) {
  // Solo para tareas nuevas que no tienen googleTasksSync configurado
  if (this.isNew && !this.googleTasksSync) {
    this.googleTasksSync = {
      enabled: false, // Se habilitará cuando el usuario active Google Tasks
      syncStatus: 'pending',
      needsSync: false,
      localVersion: 1
    };
  }
  
  // Marcar para sincronización si la tarea fue modificada localmente (no en import desde Google)
  if (
    !this.isNew
    && this.isModified()
    && this.googleTasksSync?.enabled
    && !this.$locals?.skipGoogleSyncMark
  ) {
    // googleTasksSync es Mixed: asignar en sitio no se persiste, hay que usar set()
    const nextVersion = (this.googleTasksSync.localVersion || 0) + 1;
    this.set('googleTasksSync.needsSync', true);
    this.set('googleTasksSync.localVersion', nextVersion);
    this.set('googleTasksSync.syncStatus', 'pending');
    this.$locals.markedGooglePending = true;
  }
  
  next();
});

// Middleware para mapear estados entre Google Tasks y nuestra app
tareaSchema.methods.toGoogleTaskFormat = function() {
  const due = this.fechaVencimiento || this.fechaInicio;
  return {
    id: this.googleTasksSync?.googleTaskId,
    title: this.titulo,
    notes: this.descripcion || '',
    status: this.completada ? 'completed' : 'needsAction',
    due: due ? Tareas.formatGoogleDueDateOnly(due) : null,
    completed: this.completada && this.googleTasksSync?.completed ? this.googleTasksSync.completed.toISOString() : null,
    parent: this.googleTasksSync?.parent || null,
    position: this.googleTasksSync?.position || null,
    updated: this.googleTasksSync?.updated || this.updatedAt
  };
};

// Método para verificar si la sincronización está bloqueada por timeout
tareaSchema.methods.isSyncTimedOut = function() {
  if (this.googleTasksSync?.syncStatus !== 'syncing') return false;
  
  const syncingStartedAt = this.googleTasksSync?.syncingStartedAt;
  if (!syncingStartedAt) return true; // Si no hay timestamp, considerar timeout
  
  const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
  return syncingStartedAt < fiveMinutesAgo;
};

// Método para limpiar estado de sincronización bloqueado
tareaSchema.methods.clearSyncTimeout = function() {
  if (this.isSyncTimedOut()) {
    this.googleTasksSync.syncStatus = 'pending';
    this.googleTasksSync.syncingStartedAt = null;
    this.googleTasksSync.syncErrors = [];
  }
};

// Fusiona subtareas parseadas desde el campo notes de Google Tasks
tareaSchema.methods.mergeSubtareasFromParsed = function(parsedSubtareas = []) {
  if (!parsedSubtareas.length) {
    return;
  }
  const normalize = (s) =>
    String(s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  const merged = [...(this.subtareas || [])];
  for (const incoming of parsedSubtareas) {
    const norm = normalize(incoming.titulo);
    const found = merged.find((st) => normalize(st.titulo) === norm);
    if (found) {
      found.titulo = incoming.titulo;
      found.completada = incoming.completada;
      found.lastSyncDate = new Date();
    } else {
      merged.push({
        titulo: incoming.titulo,
        completada: incoming.completada,
        lastSyncDate: new Date()
      });
    }
  }
  const parsedNorms = new Set(parsedSubtareas.map((s) => normalize(s.titulo)));
  this.subtareas = merged.filter((st) => parsedNorms.has(normalize(st.titulo)));
};

tareaSchema.methods.recordGoogleDueSnapshot = function recordGoogleDueSnapshot(dueDate) {
  if (!dueDate || isNaN(dueDate.getTime())) return;
  const history = Array.isArray(this.googleDueHistory) ? [...this.googleDueHistory] : [];
  const exists = history.some((d) => {
    const prev = d instanceof Date ? d : new Date(d);
    return (
      prev.getFullYear() === dueDate.getFullYear()
      && prev.getMonth() === dueDate.getMonth()
      && prev.getDate() === dueDate.getDate()
    );
  });
  if (!exists) {
    history.push(dueDate);
    this.googleDueHistory = history;
  }
};

// Método para actualizar desde Google Tasks
tareaSchema.methods.updateFromGoogleTask = function(googleTask, parsedNotes = null) {
  // Limpiar título: remover prefijos entre corchetes y espacios extra
  const cleanedTitle = String(googleTask.title || this.titulo || 'Tarea importada')
    .replace(/^\s*(\[[^\]]+\]\s*)+/g, '')
    .replace(/\s+(\[[^\]]+\])\s+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  this.titulo = cleanedTitle || 'Tarea importada';

  if (parsedNotes) {
    this.descripcion = parsedNotes.descripcion ?? '';
    if (parsedNotes.subtareas?.length) {
      this.mergeSubtareasFromParsed(parsedNotes.subtareas);
    }
  } else {
    this.descripcion = googleTask.notes || this.descripcion;
  }

  this.completada = googleTask.status === 'completed';
  this.estado = googleTask.status === 'completed' ? 'COMPLETADA' : 'PENDIENTE';

  // Fechas: las gestiona mergeGoogleDueWithLocalSchedule en applyGoogleStatusAndDue.
  if (googleTask.due && typeof this.recordGoogleDueSnapshot === 'function') {
    const dueDate = this.constructor.parseGoogleDueDate(googleTask.due);
    if (dueDate) this.recordGoogleDueSnapshot(dueDate);
  }
  
  // Actualizar campos de Google Tasks
  if (!this.googleTasksSync) this.googleTasksSync = {};
  
  this.googleTasksSync.googleTaskId = googleTask.id;
  this.googleTasksSync.updated = googleTask.updated ? new Date(googleTask.updated) : new Date();
  this.googleTasksSync.completed = googleTask.completed ? new Date(googleTask.completed) : null;
  this.googleTasksSync.parent = null;
  this.googleTasksSync.position = googleTask.position || null;
  this.googleTasksSync.etag = googleTask.etag || null;
  this.googleTasksSync.selfLink = googleTask.selfLink || null;
  this.googleTasksSync.lastSyncDate = new Date();
  this.googleTasksSync.syncStatus = 'synced';
  this.googleTasksSync.needsSync = false;
  this.googleTasksSync.enabled = true;
  this.googleTasksSync.syncingStartedAt = null; // Limpiar timestamp de sincronización
};

// Middleware para validar fechas
tareaSchema.pre('save', function(next) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Si no hay fecha de inicio, establecer a hoy (excepto backlog y Google Tasks sin due).
  const enBacklog = this.fechaInicio === null && !this.fechaVencimiento;
  if (!this.fechaInicio && !enBacklog) {
    const isGoogleUndated = Boolean(
      this.googleTasksSync?.googleTaskId && !this.fechaVencimiento,
    );
    if (!isGoogleUndated) {
      this.fechaInicio = today;
    }
  }

  // Validar que la fecha de inicio no sea anterior a hoy si es nueva tarea
  // (excepto instancias de series o import Google: conservar due histórico)
  if (
    this.isNew
    && !this.serieId
    && this.fechaInicio
    && this.fechaInicio < today
    && !this.googleTasksSync?.googleTaskId
  ) {
    this.fechaInicio = today;
  }

  // Validar que la fecha de fin sea posterior a la fecha de inicio
  if (this.fechaFin && this.fechaInicio > this.fechaFin) {
    next(new Error('La fecha de fin debe ser posterior a la fecha de inicio'));
  }

  // Validar que la fecha de vencimiento sea posterior a la fecha de inicio
  // Solo validar si ambas fechas existen y no estamos en modo de sincronización
  if (this.fechaVencimiento && this.fechaInicio && 
      this.fechaInicio > this.fechaVencimiento && 
      (!this.isModified('googleTasksSync') || this.$locals?.markedGooglePending)) {
    next(new Error('La fecha de vencimiento debe ser posterior a la fecha de inicio'));
  }

  next();
});

// subtareas están embebidas en el documento Tareas (no son ref); no usar populate.

/**
 * Clave del turno que deja libre una fila antigua (sin clave) al cambiar de día: sin ella, la
 * serie volvería a crear o dibujar ese turno en el día original.
 */
async function resolveVacatedOccurrence(Tareas, doc, patch) {
  const before = doc.fechaVencimiento || doc.fechaInicio;
  const after = patch.fechaVencimiento || patch.fechaInicio;
  // Al backlog: el turno deja su día sin ocupar otro
  const toBacklog = patch.fechaInicio === null && patch.fechaVencimiento === null;
  if (!doc.serieId || doc.serieOcurrencia || doc.esExcepcionSerie || !before) return null;
  if (!after && !toBacklog) return null;
  if (after && new Date(before).toDateString() === new Date(after).toDateString()) return null;
  const serie = await mongoose.model('TareaSeries').findById(doc.serieId).select('rrule dtstart').lean();
  const occurrence = findSerieOccurrenceOn(serie, before);
  if (!occurrence) return null;
  const serieOcurrencia = buildSerieOccurrenceKey(doc.serieId, occurrence);
  return (await Tareas.exists({ serieOcurrencia })) ? null : serieOcurrencia;
}

/**
 * Un turno que solo existe en Foco no se envía a Google. Si ya le tocaba y pasa a otro día o al
 * backlog sí hay que enviarlo: al exportar toma la fila abierta de la recurrente, que si no
 * seguiría en Google con la fecha vieja.
 */
function leavesDayInGoogle(doc, patch) {
  const sync = doc.googleTasksSync || {};
  if (!doc.serieId || doc.esExcepcionSerie || !sync.localOccurrence) return false;
  if (sync.enabled || sync.googleTaskId || sync.deletedInGoogle) return false;
  if (patch.completada || ['COMPLETADA', 'CANCELADA'].includes(patch.estado || doc.estado)) return false;
  const dayOf = (d) => (d ? new Date(d).toDateString() : null);
  const pick = (key) => (patch[key] === undefined ? doc[key] : patch[key]);
  const before = doc.fechaVencimiento || doc.fechaInicio;
  if (dayOf(before) === dayOf(pick('fechaVencimiento') || pick('fechaInicio'))) return false;
  const turnDay = String(doc.serieOcurrencia || '').split('|')[1];
  const turn = turnDay ? new Date(`${turnDay}T00:00:00`) : new Date(before);
  return turn <= new Date();
}

// Lo mismo al importar de Google, que guarda con save()
tareaSchema.pre('save', async function() {
  if (this.isNew || !this.serieId || this.serieOcurrencia) return;
  if (!this.isModified('fechaInicio') && !this.isModified('fechaVencimiento')) return;
  const before = await this.constructor.findById(this._id)
    .select('serieId esExcepcionSerie fechaInicio fechaVencimiento').lean();
  if (!before) return;
  const vacated = await resolveVacatedOccurrence(this.constructor, before, this);
  if (vacated) this.serieOcurrencia = vacated;
});

// Middleware para validar actualizaciones parciales
tareaSchema.pre('findOneAndUpdate', async function() {
  const docToUpdate = await this.model.findOne(this.getQuery());
  if (!docToUpdate) return;

  const update = this.getUpdate();
  
  // Si hay subtareas en la actualización, manejar correctamente
  if (update.subtareas) {
    // Si las subtareas vienen como un array completo, usarlas tal como están
    if (Array.isArray(update.subtareas)) {
      // No modificar, usar las subtareas tal como vienen
      console.log('Actualizando subtareas completas:', update.subtareas.length);
    } else {
      // Si es una actualización parcial de subtareas, preservar las existentes
      update.subtareas = [
        ...docToUpdate.subtareas,
        ...update.subtareas.filter(st => 
          !docToUpdate.subtareas.some(existing => 
            existing._id.toString() === st._id?.toString()
          )
        )
      ];
    }
  }

  // Asegurar que el estado se actualice correctamente
  // Solo actualizar automáticamente si hay subtareas o si completada fue explícitamente establecido
  if (update.subtareas !== undefined || update.completada !== undefined) {
    const allSubtareas = update.subtareas !== undefined ? update.subtareas : docToUpdate.subtareas;
    
    // Solo calcular estado basado en subtareas si hay subtareas
    if (allSubtareas && allSubtareas.length > 0) {
      const todasCompletadas = allSubtareas.every(st => st.completada);
      const algunaCompletada = allSubtareas.some(st => st.completada);

      // Solo sobrescribir estado si no fue establecido explícitamente
      if (update.estado === undefined) {
        update.estado = todasCompletadas ? 'COMPLETADA' : 
                        algunaCompletada ? 'EN_PROGRESO' : 
                        'PENDIENTE';
      }
      // Solo sobrescribir completada si no fue establecido explícitamente
      if (update.completada === undefined) {
        update.completada = todasCompletadas;
      }
    } else if (update.completada !== undefined) {
      // Si no hay subtareas pero se establece completada explícitamente, respetar el estado enviado
      // No sobrescribir estado si ya fue establecido
      if (update.estado === undefined) {
        update.estado = update.completada ? 'COMPLETADA' : 'PENDIENTE';
      }
    } else if (update.subtareas !== undefined && (!allSubtareas || allSubtareas.length === 0)) {
      // Si se envía un array vacío de subtareas, no marcar como completada
      // Solo actualizar estado si no fue establecido explícitamente
      if (update.estado === undefined) {
        update.estado = 'PENDIENTE';
      }
      if (update.completada === undefined) {
        update.completada = false;
      }
    }
  }

  // Mongoose mezcla claves sueltas y $set (timestamps agrega $set.updatedAt):
  // hay que mirar ambas para detectar qué cambió.
  const patch = {};
  Object.entries(update).forEach(([key, value]) => {
    if (!key.startsWith('$')) patch[key] = value;
  });
  Object.assign(patch, update.$set || {});

  // Cambios pedidos sobre googleTasksSync, sea como objeto completo o con paths.
  const incomingSync = {};
  const whole = patch.googleTasksSync;
  if (whole && typeof whole === 'object' && !Array.isArray(whole)) {
    const plain = typeof whole.toObject === 'function' ? whole.toObject() : whole;
    Object.keys(plain).forEach((key) => {
      if (key.startsWith('$') || key === '_id' || key === '__v' || key === 'id') return;
      incomingSync[key] = plain[key];
    });
  }
  Object.keys(patch).forEach((key) => {
    if (key.startsWith('googleTasksSync.')) {
      incomingSync[key.slice('googleTasksSync.'.length)] = patch[key];
    }
  });

  const prevSync = docToUpdate.googleTasksSync || {};

  const objetivoChanged = patch.objetivo !== undefined
    && String(patch.objetivo?._id || patch.objetivo || '') !== String(docToUpdate.objetivo || '');
  if (objetivoChanged && patch.objetivo && !prevSync.googleTaskId) {
    // Con googleTaskId la lista guardada no cambia hasta que el export mueve la tarea.
    const Objetivos = mongoose.model('Objetivos');
    const objetivo = await Objetivos.findById(patch.objetivo?._id || patch.objetivo);
    const listId = objetivo?.googleTasksSync?.googleTaskListId;
    if (listId) incomingSync.googleTaskListId = listId;
  }

  const estadoChanged = patch.estado !== undefined
    && String(patch.estado) !== String(docToUpdate.estado || '');

  // Reactivar una tarea archivada por borrado en Google: queda solo local.
  if (
    prevSync.syncStatus === 'unlinked'
    && estadoChanged
    && patch.estado !== 'CANCELADA'
    && incomingSync.syncStatus === undefined
  ) {
    incomingSync.syncStatus = 'synced';
  }

  const completadaEn = resolveCompletionDate({
    before: docToUpdate,
    after: {
      completada: patch.completada ?? (patch.estado !== undefined ? false : docToUpdate.completada),
      estado: patch.estado ?? (patch.completada !== undefined ? null : docToUpdate.estado),
    },
  });
  if (completadaEn !== undefined) patch.completadaEn = completadaEn;
  const vacated = await resolveVacatedOccurrence(this.model, docToUpdate, patch);
  if (vacated) patch.serieOcurrencia = vacated;
  if (estadoChanged) patch.canceladaEn = patch.estado === 'CANCELADA' ? new Date() : null;

  // Sin fechas no hay horario: si quedara la marca, al volver a tener día reaparecería
  const dateAfter = (key) => (patch[key] === undefined ? docToUpdate[key] : patch[key]);
  if (
    (incomingSync.hasTimedSchedule ?? prevSync.hasTimedSchedule)
    && !dateAfter('fechaInicio') && !dateAfter('fechaVencimiento')
  ) incomingSync.hasTimedSchedule = false;

  if (leavesDayInGoogle(docToUpdate, patch)) {
    // Sin una fila abierta que tomar no se crea otra, salvo que el usuario pidiera sincronizarla
    if (incomingSync.enabled !== true) incomingSync.takeOverOnly = true;
    incomingSync.enabled = true;
  }

  // findByIdAndUpdate no pasa por pre('save'): marcar el export cuando cambian campos locales
  if (incomingSync.enabled ?? prevSync.enabled) {
    const sameInstant = (a, b) => {
      if (a == null && b == null) return true;
      if (a == null || b == null) return false;
      const da = a instanceof Date ? a : new Date(a);
      const db = b instanceof Date ? b : new Date(b);
      if (Number.isNaN(da.getTime()) || Number.isNaN(db.getTime())) {
        return String(a) === String(b);
      }
      return da.getTime() === db.getTime();
    };
    const textChanged = (key) => patch[key] !== undefined
      && String(patch[key] ?? '') !== String(docToUpdate[key] || '');
    const dateChanged = (key) => patch[key] !== undefined
      && !sameInstant(patch[key], docToUpdate[key]);

    if (
      incomingSync.needsSync === true
      || objetivoChanged
      || estadoChanged
      || (patch.completada !== undefined
        && Boolean(patch.completada) !== Boolean(docToUpdate.completada))
      || patch.subtareas !== undefined
      || textChanged('titulo')
      || textChanged('descripcion')
      || dateChanged('fechaInicio')
      || dateChanged('fechaFin')
      || dateChanged('fechaVencimiento')
    ) {
      // La versión siempre avanza: así un export en curso detecta que quedó viejo.
      incomingSync.needsSync = true;
      incomingSync.syncStatus = 'pending';
      incomingSync.localVersion = (prevSync.localVersion || 0) + 1;
    }
  }

  // Un único $set, con paths: no pisa campos que otro proceso escribe a la vez
  // (p. ej. googleTaskId) ni mezcla objeto completo + paths (ConflictingUpdateOperators).
  const isSyncKey = (key) => key === 'googleTasksSync' || key.startsWith('googleTasksSync.');
  const $set = {};
  Object.keys(patch).forEach((key) => {
    if (!isSyncKey(key)) $set[key] = patch[key];
  });
  const syncKeys = Object.keys(incomingSync);
  if (syncKeys.length > 0) {
    if (docToUpdate.googleTasksSync && typeof docToUpdate.googleTasksSync === 'object') {
      syncKeys.forEach((key) => {
        $set[`googleTasksSync.${key}`] = incomingSync[key];
      });
    } else {
      $set.googleTasksSync = incomingSync;
    }
  }

  const rest = {};
  Object.entries(update).forEach(([key, value]) => {
    if (!key.startsWith('$') || key === '$set') return;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const clean = Object.fromEntries(Object.entries(value).filter(([k]) => !isSyncKey(k)));
      if (Object.keys(clean).length > 0) rest[key] = clean;
    } else {
      rest[key] = value;
    }
  });

  this.setUpdate({ ...rest, $set });
});

// Middleware para validar que el objetivo pertenezca al usuario
tareaSchema.pre('save', async function(next) {
  if (this.objetivo && (this.isNew || this.isModified('objetivo'))) {
    try {
      const Objetivos = mongoose.model('Objetivos');
      const objetivo = await Objetivos.findById(this.objetivo);

      if (!objetivo) {
        throw new Error('El objetivo especificado no existe');
      }

      if (objetivo.usuario.toString() !== this.usuario.toString()) {
        throw new Error('La tarea debe pertenecer al mismo usuario que el objetivo');
      }

      const listId = objetivo.googleTasksSync?.googleTaskListId;
      if (listId) {
        if (!this.googleTasksSync) {
          this.googleTasksSync = { enabled: false };
        }
        // Con googleTaskId, la lista guardada es donde vive hoy la tarea en Google:
        // el export la compara con la del objetivo para moverla en vez de duplicarla.
        if (!this.googleTasksSync.googleTaskId || !this.googleTasksSync.googleTaskListId) {
          this.set('googleTasksSync.googleTaskListId', listId);
        }
      }
    } catch (error) {
      return next(error);
    }
  }
  next();
});

// Middleware para actualizar el estado basado en subtareas
tareaSchema.pre('save', function(next) {
  // Solo actualizar automáticamente si las subtareas fueron modificadas o es nueva
  // Y solo si el estado no fue establecido explícitamente
  if ((this.isModified('subtareas') || this.isNew) && !this.$locals?.skipGoogleSyncMark) {
    if (this.subtareas && this.subtareas.length > 0) {
      const todasCompletadas = this.subtareas.every(st => st.completada);
      const algunaCompletada = this.subtareas.some(st => st.completada);

      // Solo actualizar estado si no fue modificado explícitamente
      if (!this.isModified('estado')) {
        if (todasCompletadas) {
          this.estado = 'COMPLETADA';
          this.completada = true;
        } else if (algunaCompletada) {
          this.estado = 'EN_PROGRESO';
          this.completada = false;
        } else {
          this.estado = 'PENDIENTE';
          this.completada = false;
        }
      } else {
        // Si el estado fue modificado explícitamente, solo actualizar completada basándose en subtareas
        // pero respetar el estado establecido
        if (!this.isModified('completada')) {
          this.completada = todasCompletadas;
        }
      }
    } else {
      // Si no hay subtareas, solo actualizar si no fue establecido explícitamente
      if (!this.isModified('estado')) {
        this.estado = 'PENDIENTE';
      }
      if (!this.isModified('completada')) {
        this.completada = false;
      }
    }
  }
  next();
});

// Fecha de completado: va después de calcular el estado a partir de las subtareas
tareaSchema.pre('save', function(next) {
  if (this.isNew || this.isModified('completada') || this.isModified('estado')) {
    const done = this.completada || this.estado === 'COMPLETADA';
    const completadaEn = resolveCompletionDate({
      before: { completada: Boolean(this.completadaEn) },
      after: { completada: done },
      googleCompleted: this.googleTasksSync?.completed,
    });
    if (completadaEn !== undefined) this.completadaEn = completadaEn;
  }
  next();
});

// Middleware para actualizar el estado del objetivo cuando cambia el estado de la tarea
tareaSchema.post('save', async function() {
  if (!this.objetivo) return;
  try {
    const Objetivos = mongoose.model('Objetivos');
    const tareas = await mongoose.model('Tareas').find({ objetivo: this.objetivo });
    
    const todasCompletadas = tareas.every(tarea => tarea.estado === 'COMPLETADA');
    const algunaEnProgreso = tareas.some(tarea => tarea.estado === 'EN_PROGRESO' || tarea.estado === 'COMPLETADA');
    
    let nuevoEstado = 'PENDIENTE';
    if (todasCompletadas) {
      nuevoEstado = 'COMPLETADO';
    } else if (algunaEnProgreso) {
      nuevoEstado = 'EN_PROGRESO';
    }
    
    await Objetivos.findByIdAndUpdate(this.objetivo, { estado: nuevoEstado });
  } catch (error) {
    console.error('Error al actualizar estado del objetivo:', error);
  }
});

/** Fecha de Google Tasks → mediodía local (Google API solo guarda el día). */
tareaSchema.statics.parseGoogleDueDate = function parseGoogleDueDate(due) {
  if (!due) return null;
  const raw = String(due);
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    const y = Number(match[1]);
    const m = Number(match[2]);
    const d = Number(match[3]);
    return new Date(y, m - 1, d, 12, 0, 0, 0);
  }
  const dt = new Date(due);
  if (Number.isNaN(dt.getTime())) return null;
  return new Date(dt.getFullYear(), dt.getMonth(), dt.getDate(), 12, 0, 0, 0);
};

/** Export due date-only (RFC3339; Google descarta la hora). */
tareaSchema.statics.formatGoogleDueDateOnly = function formatGoogleDueDateOnly(date) {
  if (!date) return null;
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}T00:00:00.000Z`;
};

// Índices para acelerar las queries por rango de fechas de la agenda (Foco)
tareaSchema.index({ usuario: 1, fechaVencimiento: 1 });
tareaSchema.index({ usuario: 1, fechaInicio: 1 });
tareaSchema.index({ usuario: 1, completadaEn: 1 });
tareaSchema.index({ usuario: 1, estado: 1, fechaVencimiento: 1 });
// Rama EVENTO del overlap query de la agenda (fechaInicio <= to, fechaFin >= from)
tareaSchema.index({ usuario: 1, tipo: 1, fechaInicio: 1 });
tareaSchema.index({ serieId: 1 });
tareaSchema.index(
  { serieOcurrencia: 1 },
  { unique: true, partialFilterExpression: { serieOcurrencia: { $type: 'string' } } },
);
// Tareas por objetivo (panel de Objetivos): { objetivo, usuario }
tareaSchema.index({ usuario: 1, objetivo: 1 });
tareaSchema.index({ objetivo: 1 });
// Un googleTaskId por usuario (partial: evita colisiones con null tras soft-unlink)
tareaSchema.index(
  { usuario: 1, 'googleTasksSync.googleTaskId': 1 },
  {
    unique: true,
    partialFilterExpression: {
      'googleTasksSync.googleTaskId': { $exists: true, $type: 'string' },
    },
  },
);
tareaSchema.index(
  {
    usuario: 1,
    'googleCalendarSync.googleEventId': 1,
    'googleCalendarSync.googleCalendarId': 1,
  },
  { unique: true, sparse: true },
);

export const Tareas = mongoose.model('Tareas', tareaSchema); 