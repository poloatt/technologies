import mongoose from 'mongoose';
import { google } from 'googleapis';
import { Users, Tareas } from '../models/index.js';
import config from '../config/config.js';
import logger from '../utils/logger.js';
import { randomUUID } from 'crypto';
import {
  appendRecurrenceToNotes,
  cleanDescriptionFromGoogleNotes,
  inferRecurrenceFromGoogleNotes,
  parseRecurrenceFromNotes,
  resolveRruleFromNotes,
} from '../utils/recurrenceUtils.js';
import {
  reconcileSeriesFromGoogle,
  expandAllSeriesForUser,
  findLocalOccurrenceForGoogleTask,
  takeOverOpenGoogleTurn,
} from './googleTasksRecurrenceService.js';
import { appDay } from '../utils/googleDay.js';
import { mergeGoogleDueWithLocalSchedule } from '../utils/googleTasksScheduleMerge.js';
import {
  appendScheduleToNotes,
  isTimedScheduleInstant,
  parseScheduleFromNotes,
} from '../../../shared/utils/googleTasksScheduleNotes.js';

class GoogleTasksService {
  constructor() {
    this.oauthClients = new Map();
    this.tasksClients = new Map();
    this.rateLimitDelay = 100;
    this.maxRetries = 3;
    this.retryDelay = 1000;
    this.taskListCache = new Map();
    /** Sync completa en curso por usuario (cron y manual no deben pisarse). */
    this.runningSyncs = new Map();
    /** Consulta rápida: en curso y, por usuario, cuándo fue y desde cuándo pedir. */
    this.quickImports = new Map();
    this.quickState = new Map();
    this.quickMinGapMs = 20 * 1000;
  }

  clearTaskListCache() {
    this.taskListCache.clear();
  }

  /** Import completo solo si no hubo sync reciente o se fuerza (GTASKS_FULL_IMPORT_HOURS, default 24h). */
  shouldFullImportFromGoogle(user, options = {}) {
    if (options.fullImport === true) return true;
    if (options.fullImport === false) return false;
    const hours = parseInt(process.env.GTASKS_FULL_IMPORT_HOURS || '24', 10);
    const lastSync = user?.googleTasksConfig?.lastSync;
    if (!lastSync) return true;
    const ageMs = Date.now() - new Date(lastSync).getTime();
    return ageMs > hours * 60 * 60 * 1000;
  }

  getOAuthClient(userId) {
    const uid = String(userId);
    if (!this.oauthClients.has(uid)) {
      const oauth = new google.auth.OAuth2(
        config.google.clientId,
        config.google.clientSecret,
        `${config.backendUrl}/api/google-tasks/callback`
      );
      if (typeof oauth.setMaxListeners === 'function') {
        oauth.setMaxListeners(50);
      }
      this.oauthClients.set(uid, oauth);
    }
    return this.oauthClients.get(uid);
  }

  getTasksApi(userId) {
    const uid = String(userId);
    if (!this.tasksClients.has(uid)) {
      const oauth = this.getOAuthClient(uid);
      const quotaSuffix = uid.slice(-12);
      this.tasksClients.set(
        uid,
        google.tasks({
          version: 'v1',
          auth: oauth,
          params: { quotaUser: `attadia-${quotaSuffix}` }
        })
      );
    }
    return this.tasksClients.get(uid);
  }

  /**
   * Configura las credenciales OAuth2 para un usuario específico con manejo automático de refresh
   */
  async setUserCredentials(userId) {
    const uid = String(userId);
    const user = await Users.findById(userId);
    if (!user || !user.googleTasksConfig.accessToken) {
      throw new Error('Usuario no tiene configuración de Google Tasks');
    }

    const oauth = this.getOAuthClient(uid);
    oauth.setCredentials({
      access_token: user.googleTasksConfig.accessToken,
      refresh_token: user.googleTasksConfig.refreshToken
    });

    if (!oauth._attadiaTokensListener) {
      oauth.on('tokens', async (tokens) => {
        if (tokens.access_token) {
          logger.sync(`🔄 Tokens actualizados automáticamente para usuario ${uid}`);
          const current = await Users.findById(userId);
          await Users.findByIdAndUpdate(userId, {
            'googleTasksConfig.accessToken': tokens.access_token,
            'googleTasksConfig.refreshToken':
              tokens.refresh_token || current?.googleTasksConfig?.refreshToken,
            'googleTasksConfig.lastTokenRefresh': new Date(),
            'googleTasksConfig.tokenError': null,
            'googleTasksConfig.tokenErrorDate': null
          });
        }
      });
      oauth._attadiaTokensListener = true;
    }

    return user;
  }

  /**
   * Lista todas las tareas de una TaskList con paginación.
   * Cachea por taskListId durante la corrida actual.
   */
  async listAllTasksInList(taskListId, userId, options = {}) {
    // Cache básica por corrida (omitir si skipCache — p. ej. listado completo para soft-unlink)
    if (!options.skipCache && this.taskListCache.has(taskListId)) {
      return this.taskListCache.get(taskListId);
    }
    const tasksApi = this.getTasksApi(userId);
    const items = [];
    let pageToken = undefined;
    do {
      const resp = await this.executeWithRetry(
        () => {
          const params = {
            tasklist: taskListId,
            showCompleted: options.showCompleted ?? true,
            showHidden: options.showHidden ?? true,
            showDeleted: options.showDeleted ?? false,
            maxResults: options.maxResults ?? 100,
            pageToken,
            updatedMin: options.updatedMin,
          };
          // fields: null → sin mask (payload completo para probe / futures)
          if (options.fields !== null) {
            params.fields = options.fields
              ?? 'items(id,title,notes,status,updated,due,parent,position),nextPageToken';
          }
          return tasksApi.tasks.list(params);
        },
        `listar tareas de TaskList ${taskListId}`,
        userId
      );
      const batch = resp.data.items || [];
      items.push(...batch);
      pageToken = resp.data.nextPageToken;
    } while (pageToken);
    if (!options.skipCache) {
      this.taskListCache.set(taskListId, items);
    }
    return items;
  }

  /**
   * Ejecuta una operación con retry automático siguiendo las mejores prácticas de Google
   */
  async executeWithRetry(operation, context = '', userId = null) {
    let lastError;
    
    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      try {
        // Rate limiting
        if (attempt > 1) {
          await this.delay(this.rateLimitDelay * attempt);
        }
        
        const result = await operation();
        return result;
      } catch (error) {
        lastError = error;
        
        // Manejar errores específicos de OAuth2 primero
        if (userId && (error.message?.includes('invalid_grant') || 
                      error.response?.data?.error === 'invalid_grant')) {
          await this.handleOAuthError(error, userId);
        }
        
        // Verificar si es un error que vale la pena reintentar
        if (this.shouldRetry(error, attempt)) {
          logger.warn(`⚠️ Intento ${attempt}/${this.maxRetries} falló para ${context}:`, error.message);
          // Backoff exponencial con jitter (25%)
          const base = this.retryDelay * Math.pow(2, attempt - 1);
          const jitter = Math.floor(Math.random() * Math.ceil(base * 0.25));
          await this.delay(base + jitter);
          continue;
        } else {
          // Error no recuperable, fallar inmediatamente
          throw error;
        }
      }
    }
    
    throw lastError;
  }

  /**
   * Determina si un error debe ser reintentado
   */
  shouldRetry(error, attempt) {
    if (attempt >= this.maxRetries) return false;

    // Nunca reintentar si la cuota se excedió (no es recuperable en el mismo ciclo)
    const errorMessage = String(error?.message || error?.response?.data?.error?.message || '');
    const reasons = [
      error?.response?.data?.error?.errors?.[0]?.reason,
      error?.errors?.[0]?.reason
    ].filter(Boolean);
    if (
      errorMessage.includes('quotaExceeded') ||
      errorMessage.includes('userRateLimitExceeded') ||
      reasons.includes('quotaExceeded') ||
      reasons.includes('userRateLimitExceeded')
    ) {
      return false;
    }
    
    const retryableErrors = [
      'rateLimitExceeded',
      'internalError',
      'backendError',
      'timeout'
    ];
    
    // Códigos de error HTTP que son reintentatables
    const retryableHttpCodes = [429, 500, 502, 503, 504];
    
    // Convertir errorCode a string para evitar errores de tipo
    const errorCode = String(error.code || error.status || '');
    const httpStatus = parseInt(error.code || error.status || 0);
    
    // Verificar si el error es reintentable por código de texto o código HTTP
    return retryableErrors.some(retryableError => 
      errorCode.includes(retryableError) || 
      errorMessage.includes(retryableError)
    ) || retryableHttpCodes.includes(httpStatus);
  }

  /**
   * Detecta errores de cuota para cortar ciclos/lotes
   */
  isQuotaError(error) {
    const msg = String(error?.message || error?.response?.data?.error?.message || '');
    const reason = error?.response?.data?.error?.errors?.[0]?.reason;
    return (
      msg.includes('quotaExceeded') ||
      msg.includes('userRateLimitExceeded') ||
      reason === 'quotaExceeded' ||
      reason === 'userRateLimitExceeded'
    );
  }

  /** El recurso no existe en Google. Un 403 NO cuenta: suele ser límite de uso o permisos. */
  isNotFoundError(error) {
    const status = Number(error?.status || error?.response?.status || error?.code || 0);
    return status === 404 || status === 410;
  }

  /**
   * Backwards-compat: algunos flujos antiguos chequean "quota o userRateLimit"
   */
  isQuotaOrUserRateLimit(error) {
    return this.isQuotaError(error);
  }

  /**
   * Categoriza errores en razones estándar para métricas/SLIs
   */
  categorizeError(error) {
    try {
      if (this.isQuotaError(error)) return 'quota';
      const status = Number(error?.status || error?.code || 0);
      const msg = String(error?.message || error?.response?.data?.error?.message || '').toLowerCase();
      const reason = (error?.response?.data?.error?.errors?.[0]?.reason || '').toLowerCase();

      if (status === 401 || msg.includes('unauthorized') || reason === 'autherror') return 'auth';
      if (msg.includes('invalid_grant')) return 'auth';
      if (status === 404 || msg.includes('not found')) return 'not_found';
      if (status === 403 || msg.includes('forbidden')) return 'forbidden';
      if (status === 400 && (msg.includes('missing task id') || reason.includes('invalid'))) return 'validation';
      if ([500, 502, 503, 504].includes(status) || reason.includes('backenderror') || reason.includes('internalerror')) return 'server';
      if (status === 0 && msg.includes('network')) return 'network';
      return 'other';
    } catch {
      return 'other';
    }
  }

  /**
   * Formatea un error para logs/resultado de forma segura
   */
  formatErrorForLog(error) {
    try {
      const status = error?.status || error?.code || null;
      const reason = error?.response?.data?.error?.errors?.[0]?.reason || error?.errors?.[0]?.reason || null;
      const message = error?.message || error?.response?.data?.error?.message || String(error || '');
      const details = [];
      if (status) details.push(`status=${status}`);
      if (reason) details.push(`reason=${reason}`);
      details.push(`msg=${message}`);
      return details.join(' | ');
    } catch (e) {
      return String(error?.message || error || 'unknown error');
    }
  }

  /**
   * Verifica acceso a una TaskList:
   * - si recibe un `objetivo`, valida/crea y persiste `googleTaskListId`
   * - si recibe un `taskListId` (string), solo valida acceso y retorna el mismo id
   */
  async ensureTaskListAccessible(taskListOrObjetivo, userId) {
    const tasksApi = this.getTasksApi(userId);
    // Caso 1: string -> verificar acceso y devolver
    if (typeof taskListOrObjetivo === 'string') {
      const taskListId = taskListOrObjetivo;
      await this.executeWithRetry(
        () => tasksApi.tasklists.get({ tasklist: taskListId }),
        `verificar TaskList ${taskListId}`,
        userId
      );
      return taskListId;
    }

    // Caso 2: objetivo -> validar, re-vincular por nombre o crear TaskList
    const objetivo = taskListOrObjetivo;
    if (objetivo?.googleTasksSync?.googleTaskListId) {
      try {
        await this.executeWithRetry(
          () => tasksApi.tasklists.get({ tasklist: objetivo.googleTasksSync.googleTaskListId }),
          `verificar TaskList ${objetivo.googleTasksSync.googleTaskListId}`,
          userId
        );
        return objetivo.googleTasksSync.googleTaskListId;
      } catch (err) {
        if (!this.isNotFoundError(err)) {
          throw err;
        }
        logger.warn(
          `TaskList inaccesible para "${objetivo?.nombre}", buscando lista existente por nombre...`,
        );
        objetivo.googleTasksSync.googleTaskListId = null;
      }
    }

    await this.setUserCredentials(userId);
    const googleLists = await this.listAllGoogleTaskLists(userId);
    const index = this.buildGoogleTaskListIndex(googleLists);
    const existing = this.findGoogleTaskListForObjetivo(objetivo, index);
    if (existing) {
      this.applyGoogleTaskListSyncToObjetivo(objetivo, existing);
      await objetivo.save();
      await this.propagateGoogleTaskListIdToTareas(objetivo._id, existing.id, userId);
      logger.sync(`🔗 Re-vinculada TaskList "${existing.title}" para objetivo "${objetivo.nombre}"`);
      return existing.id;
    }

    const createResp = await this.executeWithRetry(
      () => tasksApi.tasklists.insert({ requestBody: { title: objetivo?.nombre } }),
      `crear TaskList para ${objetivo?.nombre}`,
      userId
    );

    this.applyGoogleTaskListSyncToObjetivo(objetivo, createResp.data);
    await objetivo.save();
    await this.propagateGoogleTaskListIdToTareas(objetivo._id, createResp.data.id, userId);
    return createResp.data.id;
  }

  /**
   * Maneja errores específicos de OAuth2 y tokens
   */
  async handleOAuthError(error, userId) {
    const errorMessage = String(error.message || '');
    const errorData = error.response?.data || {};
    
    // Detectar error de token inválido
    if (errorMessage.includes('invalid_grant') || 
        errorData.error === 'invalid_grant' ||
        error.status === 400 && errorData.error === 'invalid_grant') {
      
      logger.warn(`🔑 Token inválido detectado para usuario ${userId}, limpiando credenciales`);
      
      // Limpiar tokens inválidos del usuario
      await Users.findByIdAndUpdate(userId, {
        'googleTasksConfig.enabled': false,
        'googleTasksConfig.accessToken': null,
        'googleTasksConfig.refreshToken': null,
        'googleTasksConfig.lastSync': null,
        'googleTasksConfig.tokenError': 'invalid_grant',
        'googleTasksConfig.tokenErrorDate': new Date()
      });
      
      throw new Error('TOKEN_INVALID: Los tokens de Google Tasks han expirado. Por favor, reconecta tu cuenta de Google.');
    }
    
    // Detectar otros errores de autenticación
    if (error.status === 401 || errorMessage.includes('unauthorized')) {
      logger.warn(`🔐 Error de autorización para usuario ${userId}`);
      throw new Error('AUTH_ERROR: Error de autorización con Google Tasks. Por favor, reconecta tu cuenta.');
    }
    
    // Re-lanzar otros errores sin modificar
    throw error;
  }

  /**
   * Delay utility
   */
  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Optimiza operaciones en lote para reducir llamadas a la API
   */
  async batchOperation(operations, batchSize = 10) {
    const results = [];
    
    for (let i = 0; i < operations.length; i += batchSize) {
      const batch = operations.slice(i, i + batchSize);
      
      // Ejecutar operaciones en paralelo dentro del lote
      const batchPromises = batch.map(async (operation, index) => {
        try {
          // Pequeño delay entre operaciones para evitar rate limiting
          await this.delay(this.rateLimitDelay * (index + 1));
          return await operation();
        } catch (error) {
          console.error(`Error en operación ${i + index + 1}:`, error);
          return { error: error.message };
        }
      });
      
      const batchResults = await Promise.allSettled(batchPromises);
      results.push(...batchResults);
      
      // Delay entre lotes para evitar rate limiting
      if (i + batchSize < operations.length) {
        await this.delay(this.rateLimitDelay * batchSize);
      }
    }
    
    return results;
  }

  /**
   * Obtiene o crea la lista de tareas por defecto en Google Tasks
   */
  async getOrCreateDefaultTaskList(userId) {
    await this.setUserCredentials(userId);
    const tasksApi = this.getTasksApi(userId);

    try {
      // Primero intentar obtener las listas existentes con retry (paginadas)
      const taskLists = [];
      let pageToken = undefined;
      do {
      const response = await this.executeWithRetry(
          () => tasksApi.tasklists.list({ pageToken }),
        'obtener listas de tareas',
        userId
      );
        taskLists.push(...(response.data.items || []));
        pageToken = response.data.nextPageToken;
      } while (pageToken);

      // Buscar una lista llamada "Attadia Tasks" o usar la primera disponible
      let targetList = taskLists.find(list => list.title === 'Attadia Tasks');
      
      if (!targetList && taskLists.length > 0) {
        // Si no existe "Attadia Tasks", usar la lista por defecto (primera)
        targetList = taskLists[0];
      }

      if (!targetList) {
        // Si no hay listas, crear una nueva con retry
        const createResponse = await this.executeWithRetry(
          () => tasksApi.tasklists.insert({
            requestBody: {
              title: 'Attadia Tasks'
            }
          }),
          'crear lista de tareas',
          userId
        );
        targetList = createResponse.data;
      }

      return targetList;
    } catch (error) {
      console.error('Error al obtener/crear lista de tareas:', error);
      
      // Manejo específico de errores de Google APIs
      if (error.code === 403) {
        throw new Error('Permisos insuficientes para acceder a Google Tasks. Verifica que la aplicación tenga los permisos necesarios.');
      } else if (error.code === 401) {
        throw new Error('Token de acceso inválido. Por favor, reconecta tu cuenta de Google.');
      } else if (error.code === 429) {
        throw new Error('Límite de solicitudes excedido. Intenta nuevamente en unos minutos.');
      } else if (error.code >= 500) {
        throw new Error('Error temporal del servidor de Google. Intenta nuevamente más tarde.');
      } else {
        throw new Error(`Error al acceder a Google Tasks: ${error.message}`);
      }
    }
  }

  /**
   * Mueve una tarea de Google a otra TaskList con tasks.move (atómico: no deja copias).
   * Devuelve el id resultante, o null si la tarea ya no existe en la lista de origen.
   */
  async moveGoogleTaskBetweenLists(userId, sourceListId, destListId, tarea) {
    const tasksApi = this.getTasksApi(userId);
    const googleTaskId = tarea.googleTasksSync?.googleTaskId;
    if (!googleTaskId || sourceListId === destListId) {
      return googleTaskId;
    }

    let newId = null;
    try {
      const moved = await this.executeWithRetry(
        () => tasksApi.tasks.move({
          tasklist: sourceListId,
          task: googleTaskId,
          destinationTasklist: destListId,
        }),
        `mover tarea "${tarea.titulo}" a otra lista`,
        userId,
      );
      newId = moved?.data?.id || googleTaskId;
    } catch (err) {
      if (!this.isNotFoundError(err)) throw err;
      logger.warn(`Tarea "${tarea.titulo}" ya no está en la lista de origen; se creará en la nueva`);
    }

    await Tareas.updateOne(
      { _id: tarea._id },
      {
        $set: {
          'googleTasksSync.googleTaskId': newId,
          'googleTasksSync.googleTaskListId': destListId,
        },
      },
    );
    logger.sync(
      `↪️ Tarea "${tarea.titulo}" movida de lista ${sourceListId} → ${destListId}`,
    );
    return newId;
  }

  /**
   * Claim atómico para export: evita doble insert/patch bajo concurrencia.
   * Reclama también syncing stale (>5 min). Mira syncingStartedAt y no syncStatus,
   * porque una edición durante el export vuelve a poner syncStatus en 'pending'.
   */
  async claimTaskForGoogleSync(tareaId) {
    const staleBefore = new Date(Date.now() - 5 * 60 * 1000);
    return Tareas.findOneAndUpdate(
      {
        _id: tareaId,
        $or: [
          { 'googleTasksSync.syncingStartedAt': { $lte: staleBefore } },
          { 'googleTasksSync.syncingStartedAt': null }, // también si no existe
        ],
      },
      {
        $set: {
          'googleTasksSync.syncStatus': 'syncing',
          'googleTasksSync.syncingStartedAt': new Date(),
        },
      },
      { new: true },
    ).populate('objetivo');
  }

  /** Exporta una tarea a Google; si se editó mientras se enviaba, la vuelve a enviar. */
  async syncTaskToGoogle(tareaId, userId) {
    const maxPasses = 3;
    let result;
    for (let pass = 0; pass < maxPasses; pass += 1) {
      const { data, editedMeanwhile } = await this.exportTaskOnce(tareaId, userId);
      result = data ?? result;
      if (!editedMeanwhile) break;
    }
    return result;
  }

  async exportTaskOnce(tareaId, userId) {
    let tarea = await this.claimTaskForGoogleSync(tareaId);
    if (!tarea) {
      const exists = await Tareas.exists({ _id: tareaId });
      if (!exists) {
        throw new Error('Tarea no encontrada');
      }
      logger.dev(`⚠️ Tarea ${tareaId} ya está siendo sincronizada, saltando...`);
      return { data: undefined, editedMeanwhile: false };
    }

    try {
      // Limpiar título básicamente antes de sincronizar
      const tituloOriginal = tarea.titulo;
      const tituloLimpio = this.cleanTitle(tarea.titulo);
    
      // Si el título cambió, actualizarlo automáticamente
      if (tituloLimpio !== tituloOriginal) {
        logger.dev(`🔧 Limpiando título: "${tituloOriginal}" -> "${tituloLimpio}"`);
        tarea.titulo = tituloLimpio;
        await tarea.save();
      }

      await this.setUserCredentials(userId);
      const tasksApi = this.getTasksApi(userId);
    
      // Asegurar acceso a la TaskList del objetivo (crea o reubica si es necesario)
      if (!tarea.objetivo) {
        throw new Error('La tarea debe estar asociada a un objetivo');
      }
      const taskListId = await this.ensureTaskListAccessible(tarea.objetivo, userId);

      const ensuredTaskListId = taskListId;
      if (await takeOverOpenGoogleTurn(userId, tarea, taskListId, (id) => this.listAllTasksInList(id, userId, {
        showCompleted: false, showHidden: false, skipCache: true,
      }))) {
        tarea = await Tareas.findById(tareaId).populate('objetivo');
        if (!tarea) throw new Error('Tarea no encontrada tras tomar la fila de Google');
      } else if (tarea.googleTasksSync?.takeOverOnly && !tarea.googleTasksSync.googleTaskId) {
        // Se envía solo porque se movió: sin una fila que mover, crear otra sería una copia
        await Tareas.updateOne({ _id: tareaId }, {
          $set: {
            'googleTasksSync.enabled': false,
            'googleTasksSync.needsSync': false,
            'googleTasksSync.syncStatus': 'synced',
            'googleTasksSync.syncingStartedAt': null,
          },
          $unset: { 'googleTasksSync.takeOverOnly': '' },
        });
        return { data: undefined, editedMeanwhile: false };
      }
      const previousListId = tarea.googleTasksSync?.googleTaskListId;

      if (
        tarea.googleTasksSync?.googleTaskId
        && previousListId
        && previousListId !== ensuredTaskListId
      ) {
        await this.moveGoogleTaskBetweenLists(
          userId,
          previousListId,
          ensuredTaskListId,
          tarea,
        );
        tarea = await Tareas.findById(tareaId).populate('objetivo');
        if (!tarea) {
          throw new Error('Tarea no encontrada tras mover entre listas');
        }
      }

      // Versión que se está enviando; si cambia antes de terminar, queda pendiente
      const exportedVersion = tarea.googleTasksSync?.localVersion ?? null;

      tarea.googleTasksSync = {
        ...(tarea.googleTasksSync || {}),
        googleTaskListId: ensuredTaskListId,
      };
      
      // Usar el método del modelo para obtener el formato de Google Tasks
      const googleTaskData = tarea.toGoogleTaskFormat();
      
      let rruleForNotes = null;
      if (tarea.serieId) {
        const { TareaSeries } = await import('../models/index.js');
        const serie = await TareaSeries.findById(tarea.serieId).select('rrule detenida');
        rruleForNotes = serie?.detenida ? null : serie?.rrule || null;
      }
      googleTaskData.notes = this.buildTaskNotes(tarea, rruleForNotes);
      
        // Sanitizar requestBody para Google
        // - No enviar id/updated/parent/position
        delete googleTaskData.id;
        delete googleTaskData.updated;
        delete googleTaskData.parent;
        delete googleTaskData.position;
        // - Quitar completed si es null/undefined (Google lo calcula con status)
        if (googleTaskData.completed == null) {
          delete googleTaskData.completed;
        }
        // - Truncar notas por seguridad
        if (googleTaskData.notes && googleTaskData.notes.length > 7000) {
          googleTaskData.notes = googleTaskData.notes.slice(0, 7000);
        }
      
      // Eliminar campos que Google Tasks maneja automáticamente en creación
        // (ya eliminados arriba, mantenemos lógica por claridad)

      let googleTask;
      let parentGoogleTaskId = tarea.googleTasksSync?.googleTaskId || null;
      
      // Inicializar googleTasksSync si no existe (claim ya marcó syncing)
      if (!tarea.googleTasksSync) {
        tarea.googleTasksSync = {
          enabled: true,
          syncStatus: 'syncing',
          needsSync: true,
          localVersion: 1,
        };
      }

      if (tarea.googleTasksSync.googleTaskId) {
        try {
          // Obtener estado actual para evitar PATCH si no hay cambios
          let shouldPatch = true;
          try {
            const current = await this.executeWithRetry(
              () => tasksApi.tasks.get({
                tasklist: taskListId,
                task: tarea.googleTasksSync.googleTaskId,
                fields: 'id,title,status,notes,due'
              }),
              `obtener tarea actual ${tarea.titulo}`,
              userId
            );
            if (this.equalsForPatch(current.data, googleTaskData)) {
              shouldPatch = false;
              logger.dev?.(`⏭️ Sin cambios para "${tarea.titulo}", se omite patch`);
            }
          } catch (getErr) {
            // Si falla el GET, seguir el flujo normal (PATCH intentará y manejará errores)
          }

          // Actualizar tarea existente con retry
          if (shouldPatch) {
            googleTask = await this.executeWithRetry(
              () => tasksApi.tasks.patch({
                tasklist: ensuredTaskListId,
                task: tarea.googleTasksSync.googleTaskId,
                requestBody: googleTaskData,
                fields: 'id,title,status,updated' // Solo campos necesarios
              }),
              `actualizar tarea ${tarea.titulo}`,
              userId
            );
            parentGoogleTaskId = googleTask?.data?.id || tarea.googleTasksSync.googleTaskId;
            try {
              logger.sync?.(`📝 Actualizada tarea: "${tarea.titulo}" ctx=${JSON.stringify({ taskListId, taskId: parentGoogleTaskId })}`);
            } catch { /* ignore */ }
          } else {
            // No hay cambios: asegurar que tenemos el id para subtareas
            parentGoogleTaskId = tarea.googleTasksSync.googleTaskId;
          }
        } catch (error) {
          // Si la tarea no existe o el ID es inválido/inaccesible, crear una nueva
          const isMissingOrInvalid =
            this.isNotFoundError(error) ||
            (error?.status === 400 && (
              String(error?.message || '').includes('Missing task ID') ||
              String(error?.errors?.[0]?.message || '').includes('Missing task ID') ||
              String(error?.response?.data?.error?.errors?.[0]?.message || '').includes('Missing task ID') ||
              String(error?.response?.data?.error?.reason || '').includes('invalid')
            ));

          if (isMissingOrInvalid) {
            console.log(`[INFO] Tarea "${tarea.titulo}" no existe/ID inválido o inaccesible, creando nueva...`);
            delete googleTaskData.id; // redundante por sanitización, pero seguro
            googleTask = await this.executeWithRetry(
              () => tasksApi.tasks.insert({
                tasklist: ensuredTaskListId,
                requestBody: googleTaskData,
                fields: 'id,title,status,updated'
              }),
              `crear tarea ${tarea.titulo} (reemplazo de inválida/inexistente)`,
              userId
            );
            // Actualizar el documento local con el nuevo ID de Google
            await Tareas.findByIdAndUpdate(tareaId, {
              'googleTasksSync.googleTaskId': googleTask.data.id,
              'googleTasksSync.googleTaskListId': ensuredTaskListId
            });
            parentGoogleTaskId = googleTask.data.id;
          } else {
            throw error; // Re-lanzar otros errores
          }
        }
      } else {
        // Crear nueva tarea con retry
        googleTask = await this.executeWithRetry(
          () => tasksApi.tasks.insert({
            tasklist: ensuredTaskListId,
            requestBody: googleTaskData,
            fields: 'id,title,status,updated' // Solo campos necesarios
          }),
          `crear tarea ${tarea.titulo}`,
          userId
        );

        // Actualizar el documento local con el ID de Google
        await Tareas.findByIdAndUpdate(tareaId, {
          'googleTasksSync.googleTaskId': googleTask.data.id,
          'googleTasksSync.googleTaskListId': ensuredTaskListId
        });
        parentGoogleTaskId = googleTask.data.id;
      }

      // Actualizar estado de sincronización (limpiar needsSync o el pending sticky bloquea imports)
      const syncedAt = new Date();
      const finished = await Tareas.updateOne(
        { _id: tareaId, 'googleTasksSync.localVersion': exportedVersion },
        {
          $set: {
            'googleTasksSync.googleTaskListId': ensuredTaskListId,
            'googleTasksSync.lastSyncDate': syncedAt,
            'googleTasksSync.updated': syncedAt,
            'googleTasksSync.syncStatus': 'synced',
            'googleTasksSync.needsSync': false,
            'googleTasksSync.syncErrors': [],
            'googleTasksSync.syncingStartedAt': null,
            'googleTasksSync.localVersion': exportedVersion ?? 1,
            'googleTasksSync.lastSyncedLocalVersion': exportedVersion ?? 1,
          },
        },
      );
      let editedMeanwhile = false;
      if (finished.matchedCount === 0) {
        // Editada durante el envío: liberar el claim sin tocar la marca de pendiente
        const released = await Tareas.updateOne(
          { _id: tareaId },
          {
            $set: {
              'googleTasksSync.googleTaskListId': ensuredTaskListId,
              'googleTasksSync.updated': syncedAt,
              'googleTasksSync.syncingStartedAt': null,
              'googleTasksSync.lastSyncedLocalVersion': exportedVersion ?? 0,
            },
          },
        );
        editedMeanwhile = released.matchedCount > 0;
      }

      // Devolver datos consistentes aun cuando no hubo PATCH/INSERT
      const resultData = googleTask?.data || {
        id: parentGoogleTaskId || tarea.googleTasksSync?.googleTaskId || null,
        title: tarea.titulo,
        status: tarea.completada ? 'completed' : 'needsAction'
      };
      return { data: resultData, editedMeanwhile };
    } catch (error) {
      console.error('Error al sincronizar tarea a Google:', error);
      
      // Registrar error
      await Tareas.updateOne({ _id: tareaId }, {
        $set: {
          'googleTasksSync.syncStatus': 'error',
          'googleTasksSync.needsSync': true, // sigue pendiente: no pisar con el import
          'googleTasksSync.syncErrors': [error.message],
          'googleTasksSync.syncingStartedAt': null, // Limpiar timestamp
        },
      });
      
      throw error;
    }
  }

  /**
   * Lista todas las TaskLists de Google del usuario (paginado).
   */
  async listAllGoogleTaskLists(userId) {
    const tasksApi = this.getTasksApi(userId);
    const items = [];
    let pageToken;
    do {
      const resp = await this.executeWithRetry(
        () => tasksApi.tasklists.list({ pageToken, maxResults: 100 }),
        'listar TaskLists de Google',
        userId,
      );
      items.push(...(resp.data.items || []));
      pageToken = resp.data.nextPageToken;
    } while (pageToken);
    return items;
  }

  buildGoogleTaskListIndex(googleTaskLists) {
    const byId = new Map();
    const byNormTitle = new Map();
    for (const list of googleTaskLists) {
      byId.set(list.id, list);
      const norm = this.normalizeTitleStrong(list.title || '');
      if (norm && !byNormTitle.has(norm)) {
        byNormTitle.set(norm, list);
      }
    }
    return { byId, byNormTitle };
  }

  applyGoogleTaskListSyncToObjetivo(objetivo, taskList) {
    objetivo.googleTasksSync = {
      ...(objetivo.googleTasksSync?.toObject?.() || objetivo.googleTasksSync || {}),
      enabled: true,
      googleTaskListId: taskList.id,
      syncStatus: 'synced',
      needsSync: false,
      lastSyncDate: new Date(),
      etag: taskList.etag,
      selfLink: taskList.selfLink,
    };
  }

  /**
   * Busca la TaskList de Google para un objetivo (ID guardado o nombre normalizado).
   */
  findGoogleTaskListForObjetivo(objetivo, { byId, byNormTitle }, usedGoogleListIds = new Set()) {
    const storedId = objetivo.googleTasksSync?.googleTaskListId;
    if (storedId && byId.has(storedId) && !usedGoogleListIds.has(storedId)) {
      return byId.get(storedId);
    }
    const norm = this.normalizeTitleStrong(objetivo.nombre || '');
    if (!norm || !byNormTitle.has(norm)) return null;
    const list = byNormTitle.get(norm);
    if (usedGoogleListIds.has(list.id)) return null;
    return list;
  }

  async propagateGoogleTaskListIdToTareas(objetivoId, googleTaskListId, userId) {
    await Tareas.updateMany(
      {
        objetivo: objetivoId,
        usuario: userId,
        // Las que ya están en Google conservan su lista real: el export las mueve
        $or: [
          { 'googleTasksSync.googleTaskId': null },
          { 'googleTasksSync.googleTaskListId': null },
        ],
      },
      { $set: { 'googleTasksSync.googleTaskListId': googleTaskListId } },
    );
  }

  /**
   * La TaskList se borró en Google: conservar las tareas locales. Las abiertas se
   * vuelven a exportar a la lista nueva; las hechas o canceladas quedan como historial.
   */
  async detachTareasFromDeletedList(objetivoId, deletedListId, newListId, userId) {
    const base = {
      objetivo: objetivoId,
      usuario: userId,
      'googleTasksSync.googleTaskListId': deletedListId,
      'googleTasksSync.googleTaskId': { $type: 'string' },
    };
    const moved = {
      'googleTasksSync.googleTaskId': null,
      'googleTasksSync.googleTaskListId': newListId,
    };
    await Tareas.updateMany(
      { ...base, estado: { $nin: ['COMPLETADA', 'CANCELADA'] }, completada: { $ne: true } },
      {
        $set: { ...moved, 'googleTasksSync.needsSync': true, 'googleTasksSync.syncStatus': 'pending' },
        $inc: { 'googleTasksSync.localVersion': 1 },
      },
    );
    await Tareas.updateMany(base, {
      $set: { ...moved, 'googleTasksSync.needsSync': false, 'googleTasksSync.syncStatus': 'synced' },
    });
  }

  /**
   * Si varios objetivos comparten el mismo googleTaskListId, deja solo el primero vinculado.
   */
  async dedupeObjetivoGoogleTaskListIds(objetivos) {
    const byListId = new Map();
    for (const objetivo of objetivos) {
      const listId = objetivo.googleTasksSync?.googleTaskListId;
      if (!listId) continue;
      if (!byListId.has(listId)) byListId.set(listId, []);
      byListId.get(listId).push(objetivo);
    }
    let cleared = 0;
    for (const [, group] of byListId) {
      if (group.length <= 1) continue;
      for (let i = 1; i < group.length; i += 1) {
        const objetivo = group[i];
        objetivo.googleTasksSync = {
          ...(objetivo.googleTasksSync?.toObject?.() || objetivo.googleTasksSync || {}),
          googleTaskListId: null,
          syncStatus: 'pending',
          needsSync: true,
        };
        await objetivo.save();
        // Sus tareas siguen en la lista compartida: el export las mueve a la propia
        await Tareas.updateMany(
          {
            objetivo: objetivo._id,
            'googleTasksSync.enabled': true,
            'googleTasksSync.googleTaskId': { $type: 'string' },
          },
          {
            $set: { 'googleTasksSync.needsSync': true, 'googleTasksSync.syncStatus': 'pending' },
            $inc: { 'googleTasksSync.localVersion': 1 },
          },
        );
        cleared += 1;
        logger.warn(
          `⚠️ Objetivo "${objetivo.nombre}" desvinculado: googleTaskListId duplicado`,
        );
      }
    }
    return cleared;
  }

  /**
   * Resuelve el Objetivo local para una TaskList de Google (por ID o por nombre).
   */
  async resolveObjetivoForGoogleTaskList(userId, taskList, Objetivos, { autoCreate = false } = {}) {
    let objetivo = await Objetivos.findOne({
      'googleTasksSync.googleTaskListId': taskList.id,
      usuario: userId,
    });

    if (objetivo) return objetivo;

    const normList = this.normalizeTitleStrong(taskList.title || '');
    if (normList) {
      const candidatos = await Objetivos.find({ usuario: userId });
      objetivo = candidatos.find(
        (o) => this.normalizeTitleStrong(o.nombre || '') === normList,
      );
      if (objetivo) {
        const occupied = await Objetivos.findOne({
          'googleTasksSync.googleTaskListId': taskList.id,
          usuario: userId,
          _id: { $ne: objetivo._id },
        });
        if (occupied) {
          logger.warn(
            `Lista Google "${taskList.title}" ya vinculada al objetivo "${occupied.nombre}"`,
          );
          return occupied;
        }
        this.applyGoogleTaskListSyncToObjetivo(objetivo, taskList);
        await objetivo.save();
        await this.propagateGoogleTaskListIdToTareas(objetivo._id, taskList.id, userId);
        logger.sync(
          `🔗 Vinculado por nombre: lista Google "${taskList.title}" → objetivo "${objetivo.nombre}"`,
        );
        return objetivo;
      }
    }

    if (!autoCreate) return null;

    objetivo = new Objetivos({
      nombre: taskList.title,
      usuario: userId,
      descripcion: `Objetivo importado desde Google Tasks: ${taskList.title}`,
      googleTasksSync: {
        enabled: true,
        googleTaskListId: taskList.id,
        syncStatus: 'synced',
        needsSync: false,
        lastSyncDate: new Date(),
        etag: taskList.etag,
        selfLink: taskList.selfLink,
      },
    });
    await objetivo.save();
    logger.sync(`📁 Creado objetivo desde TaskList: "${taskList.title}"`);
    return objetivo;
  }

  /**
   * Sincroniza desde Google Tasks hacia Attadia - MAPEA TASKLISTS A OBJETIVOS
   */
  async syncTasksFromGoogle(userId, options = {}) {
    const user = await this.setUserCredentials(userId);
    const tasksApi = this.getTasksApi(userId);
    const { Objetivos } = await import('../models/index.js');
    // Lo que cambie en Google desde acá entra en la próxima sync
    const importStartedAt = new Date();

    try {
      const googleTaskLists = await this.listAllGoogleTaskLists(userId);
      const syncResults = {
        created: 0,
        updated: 0,
        errors: [],
        /** @deprecated use skippedTaskLists + skippedTasks */
        skipped: 0,
        skippedTaskLists: 0,
        skippedTasks: 0,
        deletedLocalNotInGoogle: 0,
        unlinkedLocalNotInGoogle: 0,
        dedupLocalGroups: 0,
        dedupLocalRemoved: 0,
        series: { seriesCreated: 0, seriesUpdated: 0, instancesLinked: 0 },
      };

      logger.sync(`📥 Importando desde ${googleTaskLists.length} TaskLists de Google Tasks`);

      const repairedUnlinked = await this.repairPreviouslyUnlinkedTasks(userId);
      if (repairedUnlinked > 0) {
        logger.sync(`🩹 Archivadas ${repairedUnlinked} tareas previamente desvinculadas de Google`);
      }

      // Import incremental salvo full sync explícito (necesario para detectar series recurrentes)
      let updatedMin = null;
      const lastSync = user?.googleTasksConfig?.lastSync ? new Date(user.googleTasksConfig.lastSync) : null;
      if (!options.fullImport && lastSync && !Number.isNaN(lastSync.getTime())) {
        updatedMin = new Date(lastSync.getTime() - 5 * 60 * 1000).toISOString();
        logger.sync(`🔎 Import incremental (updatedMin=${updatedMin})`);
      } else if (options.fullImport) {
        logger.sync('🔎 Import completo (sin updatedMin) para series y tareas recurrentes');
      }
      
      const autoCreateObjetivos = process.env.GTASKS_AUTO_CREATE_OBJETIVOS === 'true';

      /** Ids presentes por lista, para detectar borradas y movidas al final. */
      const presentByList = new Map();
      const linkedLists = [];

      // Por cada TaskList, buscar o crear el objetivo correspondiente
      for (const taskList of googleTaskLists) {
        try {
          let objetivo = await this.resolveObjetivoForGoogleTaskList(
            userId,
            taskList,
            Objetivos,
            { autoCreate: autoCreateObjetivos },
          );

          if (!objetivo) {
            syncResults.skippedTaskLists++;
            syncResults.skipped++;
            logger.sync(
              `⏭️ Omitida TaskList sin objetivo vinculado: "${taskList.title}" (crea un Objetivo con el mismo nombre o activa GTASKS_AUTO_CREATE_OBJETIVOS)`,
            );
            continue;
          }

          linkedLists.push({ taskList, objetivo });

          if (objetivo) {
            // Actualizar objetivo existente si el nombre cambió
            if (objetivo.nombre !== taskList.title) {
              objetivo.nombre = taskList.title;
              objetivo.googleTasksSync.lastSyncDate = new Date();
              await objetivo.save();
              logger.sync(`📝 Actualizado objetivo desde TaskList: "${taskList.title}"`);
            }
          }

          // Importar tareas de esta TaskList al objetivo (paginado + opcional updatedMin)
          const googleTasks = await this.listAllTasksInList(
            taskList.id,
            userId,
            {
              showCompleted: true,
              showHidden: true,
              maxResults: 100,
              fields: 'items(id,title,notes,status,updated,due,parent,position),nextPageToken',
              updatedMin
            }
          );
          
          const { mainTasks, existingByGoogleId } = await this.importListTasks(
            userId, taskList, objetivo, googleTasks, syncResults,
          );
          const isFullImport = !updatedMin;

          // Anclas recurrentes: local COMPLETADA pero Google ya roló a needsAction + due nuevo.
          // El list incremental (updatedMin) no las trae si Google.updated es viejo.
          try {
            const rolled = await this.refreshStaleCompletedGoogleAnchors(
              userId,
              taskList.id,
              objetivo._id,
              existingByGoogleId,
            );
            syncResults.updated += rolled;
          } catch (rollErr) {
            logger.warn?.(
              `No se pudo refrescar anclas completadas en "${taskList.title}": ${rollErr.message}`,
            );
          }

          try {
            const closed = await this.refreshPendingAnchorsCompletedInGoogle(
              userId,
              taskList.id,
              objetivo._id,
              existingByGoogleId,
            );
            syncResults.updated += closed;
          } catch (pendingErr) {
            logger.warn?.(
              `No se pudo cerrar pendientes ya hechas en Google en "${taskList.title}": ${pendingErr.message}`,
            );
          }

          // Ids presentes (incluye subtareas): se usa al final para detectar borradas
          try {
            presentByList.set(taskList.id, await this.listPresentGoogleIds(taskList.id, userId));
          } catch (presentErr) {
            logger.warn?.(`No se pudieron listar ids de "${taskList.title}": ${presentErr.message}`);
          }

          if (isFullImport) {
          // Limpieza: deduplicar en BD por título normalizado dentro del objetivo cuando NO tienen googleTaskId
          try {
            const tareasSinId = await Tareas.find({
              usuario: userId,
              objetivo: objetivo._id,
              $and: [
                { $or: [{ serieId: { $exists: false } }, { serieId: null }] },
                {
                  $or: [
                    { 'googleTasksSync.googleTaskId': { $exists: false } },
                    { 'googleTasksSync.googleTaskId': null },
                  ],
                },
              ],
            });
            const norm = (s) => this.normalizeTitleStrong(s || '');
            const buckets = new Map();
            for (const t of tareasSinId) {
              const key = norm(t.titulo);
              if (!buckets.has(key)) buckets.set(key, []);
              buckets.get(key).push(t);
            }
            const groups = Array.from(buckets.values()).filter(g => g.length > 1);
            for (const group of groups) {
              // Mantener el que tenga más subtareas; en empate, el más reciente
              group.sort((a, b) => {
                const sa = a.subtareas?.length || 0;
                const sb = b.subtareas?.length || 0;
                if (sa !== sb) return sb - sa;
                const ua = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
                const ub = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
                return ub - ua;
              });
              const keep = group[0];
              // Solo borrar shells vacíos del mismo día (evitar borrar tareas legítimas homónimas)
              const remove = group.slice(1).filter((r) => this.shouldRemoveLocalTitleDedupeCandidate(keep, r));
              if (remove.length > 0) {
                logger.sync(`🧹 Dedupe local por título: mantener "${keep.titulo}", eliminar ${remove.length}`);
                await Promise.allSettled(remove.map(r => Tareas.findByIdAndDelete(r._id)));
                syncResults.dedupLocalGroups += 1;
                syncResults.dedupLocalRemoved += remove.length;
              }
            }
          } catch (dedupeErr) {
            logger.warn?.(`No se pudo deduplicar tareas locales sin id en "${taskList.title}": ${dedupeErr.message}`);
          }
          } // isFullImport

          // Siempre reconciliar series (aunque el incremental no traiga updates):
          // local puede tener googleDueHistory / recurrenceHint pendientes.
          try {
            const serieStats = await reconcileSeriesFromGoogle(
              userId,
              objetivo._id,
              taskList.id,
              mainTasks,
            );
            syncResults.series.seriesCreated += serieStats.seriesCreated;
            syncResults.series.seriesUpdated += serieStats.seriesUpdated;
            syncResults.series.instancesLinked += serieStats.instancesLinked;
          } catch (serieErr) {
            logger.warn?.(`Reconcile series falló para "${taskList.title}": ${serieErr.message}`);
          }

        } catch (error) {
          console.error(`Error al procesar TaskList "${taskList.title}":`, error);
          syncResults.errors.push(`TaskList ${taskList.title}: ${error.message}`);
        }
      }

      await this.archiveTasksDeletedInGoogle(
        userId,
        googleTaskLists,
        linkedLists,
        presentByList,
        syncResults,
        importStartedAt,
      );

      // Si algo falló no avanzar: la próxima sync vuelve a pedir la misma ventana
      if (syncResults.errors.length === 0) {
        await Users.findByIdAndUpdate(userId, {
          'googleTasksConfig.lastSync': importStartedAt,
        });
      } else {
        logger.warn(`lastSync no avanza: ${syncResults.errors.length} errores al importar`);
      }

      logger.sync(`📊 Resumen de importación: ${syncResults.created} creadas, ${syncResults.updated} actualizadas`);
      return syncResults;
      
    } catch (error) {
      console.error('Error al sincronizar desde Google Tasks:', error);
      throw error;
    }
  }

  /** Crea o actualiza en Foco las tareas que Google devolvió de una lista. */
  async importListTasks(userId, taskList, objetivo, googleTasks, syncResults) {
    // Filtrar solo tareas principales (sin parent) - las subtareas se manejan por separado
    // Completadas primero: crean el turno siguiente, y la fila nueva de Google se une a él
    const isOpen = (task) => Number(task.status !== 'completed');
    const mainTasks = (googleTasks || [])
      .filter(task => !task.parent)
      .sort((a, b) => isOpen(a) - isOpen(b));
    
    logger.sync(`📋 Procesando ${mainTasks.length} tareas principales de "${taskList.title}"`);

    const googleIds = mainTasks.map((t) => t.id).filter(Boolean);
    const existingByGoogleId = new Map();
    if (googleIds.length > 0) {
      const existingBatch = await Tareas.find({
        usuario: userId,
        'googleTasksSync.googleTaskId': { $in: googleIds },
      });
      for (const doc of existingBatch) {
        const gid = doc.googleTasksSync?.googleTaskId;
        if (gid) existingByGoogleId.set(gid, doc);
      }
    }

    for (const googleTask of mainTasks) {
      try {
        let tarea = existingByGoogleId.get(googleTask.id);
        if (!tarea) {
          // Google recién expone un turno que Foco ya había creado: es el mismo, no otro
          tarea = await findLocalOccurrenceForGoogleTask(userId, {
            titulo: this.cleanTitle(googleTask.title),
            taskListId: taskList.id,
            due: Tareas.parseGoogleDueDate(googleTask.due),
          });
          if (tarea) {
            tarea.googleTasksSync.googleTaskId = googleTask.id;
            tarea.googleTasksSync.enabled = true;
            // Ya hecho en Foco: falta avisarle a Google
            if (tarea.completada && googleTask.status !== 'completed') {
              tarea.googleTasksSync.needsSync = true;
              tarea.googleTasksSync.syncStatus = 'pending';
            }
            existingByGoogleId.set(googleTask.id, tarea);
          }
        }

        if (tarea) {
          const localPending = this.hasLocalPendingGoogleSync(tarea);
          if (!localPending) this.relocateToGoogleList(tarea, taskList.id, objetivo._id);
          const statusMismatch = this.statusDiffersFromGoogle(tarea, googleTask);
          const dueMismatch = this.googleDueDiffersFromLocal(tarea, googleTask);
          // Recurrentes Google: tras completar, la API deja needsAction + due nuevo.
          // El incremental (updatedMin) a veces no trae el task; este path cubre
          // cuando sí llega. Ver también refreshStaleCompletedGoogleAnchors.
          const shouldImportContent = this.shouldImportContentFromGoogle(tarea, googleTask)
            || statusMismatch
            || dueMismatch;
          if (shouldImportContent && !localPending) {
            this.applyNotesFromGoogle(tarea, googleTask);
            tarea.titulo = this.cleanTitle(tarea.titulo || googleTask.title);
          }
          // Con export pendiente no pisar completion local; due solo si Google es más reciente
          if (localPending) {
            if (this.shouldApplyGoogleDueDespitePending(tarea, googleTask)) {
              this.applyGoogleDueFromGoogle(tarea, googleTask);
            }
          } else if (await this.keepCompletedOccurrenceAndSpawnNext(tarea, googleTask, userId)) {
            existingByGoogleId.set(googleTask.id, tarea);
            syncResults.updated++;
          } else if (googleTask.status === 'completed' || googleTask.hidden) {
            this.applyGoogleStatusFromGoogle(tarea, googleTask, { preservePendingExport: false });
          } else if (
            tarea.serieId
            && (tarea.completada || String(tarea.estado || '').toUpperCase() === 'COMPLETADA')
          ) {
            // needsAction de una serie no reabre la ocurrencia ya hecha
          } else {
            this.applyGoogleStatusAndDue(tarea, googleTask);
          }
          if (shouldImportContent || statusMismatch || dueMismatch || tarea.isModified()) {
            if (!(await this.saveGoogleImport(tarea))) {
              syncResults.skippedTasks++;
              syncResults.skipped++;
              continue;
            }
            syncResults.updated++;
            if (shouldImportContent || statusMismatch || dueMismatch) {
              logger.sync(`📝 Actualizada tarea desde Google: "${googleTask.title}"`);
            }
            if (googleTask.status === 'completed' || googleTask.hidden) {
              await this.rollForwardCompletedGoogleRecurring(tarea, userId);
            } else {
              await this.reactivateSerieAfterGoogleRollForward(tarea, userId);
            }
          } else {
            syncResults.skippedTasks++;
            syncResults.skipped++;
          }
        } else {
          const tituloLimpio = this.cleanTitle(googleTask.title);

          if (await this.isBeingExportedNow(userId, googleTask.id, tituloLimpio)) {
            syncResults.skippedTasks++;
            syncResults.skipped++;
            continue;
          }

          const nuevaTarea = new Tareas({
            titulo: tituloLimpio,
            usuario: userId,
            prioridad: 'BAJA',
            objetivo: objetivo._id,
            // Google no envía la hora: sin esto quedaría la de esta importación
            fechaInicio: null,
          });

          this.applyNotesFromGoogle(nuevaTarea, googleTask);
          this.applyGoogleStatusAndDue(nuevaTarea, googleTask);
          nuevaTarea.googleTasksSync.googleTaskListId = taskList.id;

          this.markSaveFromGoogleImport(nuevaTarea);
          await nuevaTarea.save();
          existingByGoogleId.set(googleTask.id, nuevaTarea);
          syncResults.created++;
          logger.sync(`📥 Creada tarea: "${tituloLimpio}"`);
        }

      } catch (error) {
        if (error?.code === 11000) {
          // La importó a la vez la otra sincronización (rápida o completa)
          syncResults.skippedTasks++;
          syncResults.skipped++;
          continue;
        }
        console.error(`Error al procesar tarea "${googleTask.title}":`, error);
        syncResults.errors.push(`${googleTask.title}: ${error.message}`);
      }
    }

    return { mainTasks, existingByGoogleId };
  }

  /**
   * Trae de Google solo lo que cambió desde la última vez: una petición por lista. No exporta, no
   * revisa series ni mueve `lastSync`: de eso se encarga la sync completa.
   * @returns {Promise<{ enabled: boolean, changed: number }>}
   */
  async quickImport(userId) {
    const key = String(userId);
    if (this.quickImports.has(key)) return this.quickImports.get(key);
    // Varias pestañas abiertas cuentan como una
    if (Date.now() - (this.quickState.get(key)?.at || 0) < this.quickMinGapMs) {
      return { enabled: true, changed: 0 };
    }
    const run = this.runQuickImport(key).finally(() => this.quickImports.delete(key));
    this.quickImports.set(key, run);
    return run;
  }

  async runQuickImport(userId) {
    const user = await Users.findById(userId).select('googleTasksConfig').lean();
    const { enabled, accessToken, syncDirection = 'bidirectional', lastSync } = user?.googleTasksConfig || {};
    if (!enabled || !accessToken || syncDirection === 'to_google') return { enabled: false, changed: 0 };
    // La primera importación es la completa
    if (!lastSync) return { enabled: true, changed: 0 };

    const startedAt = new Date();
    const previous = this.quickState.get(userId);
    const state = { at: startedAt.getTime(), since: previous?.since || new Date(lastSync) };
    this.quickState.set(userId, state);
    // Un margen, porque el reloj de Google no es el nuestro
    const updatedMin = new Date(state.since.getTime() - 2 * 60 * 1000).toISOString();

    await this.setUserCredentials(userId);
    const { Objetivos } = await import('../models/index.js');
    const objetivos = await Objetivos.find({
      usuario: userId,
      'googleTasksSync.googleTaskListId': { $type: 'string' },
    });
    const syncResults = { created: 0, updated: 0, errors: [], skipped: 0, skippedTasks: 0 };
    const deletedIn = [];

    await Promise.all(objetivos.map(async (objetivo) => {
      const taskList = { id: objetivo.googleTasksSync.googleTaskListId, title: objetivo.nombre };
      const items = await this.listAllTasksInList(taskList.id, userId, {
        showDeleted: true,
        updatedMin,
        fields: 'items(id,title,notes,status,updated,due,parent,position,deleted),nextPageToken',
        skipCache: true,
      });
      const deletedIds = items.filter((t) => t.deleted).map((t) => t.id);
      if (deletedIds.length) deletedIn.push({ listId: taskList.id, deletedIds });

      await this.importListTasks(
        userId, taskList, objetivo, items.filter((t) => !t.deleted), syncResults,
      );
    }));

    const linkedIds = objetivos.map((o) => o.googleTasksSync.googleTaskListId);
    // Con errores no se borra nada: pudo haberse movido a la lista que falló
    const removed = syncResults.errors.length
      ? 0
      : await this.archiveQuickDeletions(userId, deletedIn, linkedIds);
    // Si algo falló, la próxima vuelve a pedir la misma ventana
    if (!syncResults.errors.length) state.since = startedAt;
    return { enabled: true, changed: syncResults.created + syncResults.updated + removed };
  }

  /**
   * Borradas en Google que Foco todavía tiene. Mover una tarea de lista también la «borra» en la
   * vieja: si pasó a otra lista de Foco ya se importó ahí; si está en una que Foco no sigue, se deja.
   */
  async archiveQuickDeletions(userId, deletedIn, linkedIds) {
    if (!deletedIn.length) return 0;
    const locales = await Tareas.find({
      usuario: userId,
      $or: deletedIn.map(({ listId, deletedIds }) => ({
        'googleTasksSync.googleTaskId': { $in: deletedIds },
        'googleTasksSync.googleTaskListId': listId,
      })),
    });
    const borradas = locales.filter((t) => !this.hasLocalPendingGoogleSync(t));
    if (!borradas.length) return 0;

    const otherLists = (await this.listAllGoogleTaskLists(userId)).filter(({ id }) => !linkedIds.includes(id));
    const elsewhere = await Promise.all(otherLists.map(({ id }) => this.listPresentGoogleIds(id, userId)));
    let count = 0;
    for (const t of borradas) {
      if (elsewhere.some((ids) => ids.has(t.googleTasksSync.googleTaskId))) continue;
      if (await this.archiveDeletedInGoogle(t)) count += 1;
    }
    return count;
  }

  /** Se borró en Google: sale de las listas de Foco, salvo que ya estuviera hecha. */
  async archiveDeletedInGoogle(t) {
    t.googleTasksSync.googleTaskId = null;
    t.googleTasksSync.enabled = false;
    t.googleTasksSync.needsSync = false;
    t.googleTasksSync.syncingStartedAt = null;
    t.googleTasksSync.deletedInGoogle = true;
    t.googleTasksSync.updated = new Date();
    if (t.completada || t.estado === 'COMPLETADA') {
      // Lo ya hecho sigue en el historial aunque se borre en Google
      t.googleTasksSync.syncStatus = 'synced';
    } else {
      t.googleTasksSync.syncStatus = 'unlinked';
      t.estado = 'CANCELADA';
      t.completada = false;
    }
    return this.saveGoogleImport(t);
  }

  /** Ids de tareas no borradas de una lista, subtareas incluidas. */
  async listPresentGoogleIds(taskListId, userId) {
    const items = await this.listAllTasksInList(taskListId, userId, {
      showCompleted: true,
      showHidden: true,
      showDeleted: true,
      maxResults: 100,
      fields: 'items(id,parent,deleted),nextPageToken',
      skipCache: true,
    });
    return new Set((items || []).filter((t) => !t.deleted).map((t) => t.id));
  }

  /** La tarea está en otra lista de Google: seguirla en vez de darla por borrada. */
  relocateToGoogleList(tarea, taskListId, objetivoId = null) {
    if (tarea.googleTasksSync?.googleTaskListId === taskListId
      && (!objetivoId || String(tarea.objetivo) === String(objetivoId))) return false;
    tarea.googleTasksSync.googleTaskListId = taskListId;
    tarea.markModified('googleTasksSync');
    if (objetivoId) tarea.objetivo = objetivoId;
    return true;
  }

  /**
   * Archiva las tareas que ya no están en NINGUNA lista de Google. Antes de archivar
   * comprueba todas las listas: moverla o volverla subtarea no es borrarla.
   */
  async archiveTasksDeletedInGoogle(userId, googleTaskLists, linkedLists, presentByList, syncResults, importStartedAt) {
    // Exportada durante este import: puede no figurar en ids que ya se habían listado
    const exportedMeanwhile = (t) => ['updated', 'lastSyncDate'].some(
      (k) => t.googleTasksSync?.[k] && new Date(t.googleTasksSync[k]) >= importStartedAt,
    );
    const missing = [];
    for (const { taskList, objetivo } of linkedLists) {
      const present = presentByList.get(taskList.id);
      if (!present) continue;
      const locales = await Tareas.find({
        usuario: userId,
        objetivo: objetivo._id,
        'googleTasksSync.googleTaskListId': taskList.id,
        'googleTasksSync.googleTaskId': { $exists: true, $ne: null },
      });
      missing.push(...locales.filter(
        (t) => this.shouldSoftUnlinkMissingFromGoogle(t, present) && !exportedMeanwhile(t),
      ));
    }
    if (missing.length === 0) return;

    for (const list of googleTaskLists) {
      if (presentByList.has(list.id)) continue;
      try {
        presentByList.set(list.id, await this.listPresentGoogleIds(list.id, userId));
      } catch (err) {
        logger.warn(`No se archiva nada: no se pudo revisar la lista "${list.title}": ${err.message}`);
        return;
      }
    }

    const objetivoByList = new Map(linkedLists.map((l) => [l.taskList.id, l.objetivo._id]));
    for (const t of missing) {
      try {
        const gid = t.googleTasksSync.googleTaskId;
        const foundIn = [...presentByList].find(([, ids]) => ids.has(gid))?.[0];
        if (foundIn) {
          this.relocateToGoogleList(t, foundIn, objetivoByList.get(foundIn) || null);
          await this.saveGoogleImport(t);
          continue;
        }

        if (await this.archiveDeletedInGoogle(t)) {
          syncResults.unlinkedLocalNotInGoogle += 1;
          syncResults.deletedLocalNotInGoogle += 1;
        }
      } catch (err) {
        logger.warn(`No se pudo desvincular tarea ${t._id}: ${err.message}`);
      }
    }
  }

  /**
   * Sincronización bidireccional completa
   */
  async fullSync(userId, options = {}) {
    const user = await Users.findById(userId);
    if (!user || !user.googleTasksConfig.enabled) {
      throw new Error('Google Tasks no está habilitado para este usuario');
    }

    return this.fullSyncWithUser(user, options);
  }

  /**
   * Sincroniza objetivos con TaskLists — un Objetivo ↔ una Google Task List
   */
  async syncObjetivosWithTaskLists(userId) {
    try {
      await this.setUserCredentials(userId);
      const tasksApi = this.getTasksApi(userId);
      const { Objetivos } = await import('../models/index.js');

      const objetivos = await Objetivos.find({ usuario: userId });
      const deduped = await this.dedupeObjetivoGoogleTaskListIds(objetivos);

      logger.sync(`🔄 Sincronizando ${objetivos.length} objetivos con Google TaskLists`);

      const googleTaskLists = await this.listAllGoogleTaskLists(userId);
      const index = this.buildGoogleTaskListIndex(googleTaskLists);
      const usedGoogleListIds = new Set();

      const results = {
        created: 0,
        linked: 0,
        updated: 0,
        deduped,
        errors: [],
      };

      for (const objetivo of objetivos) {
        try {
          const storedId = objetivo.googleTasksSync?.googleTaskListId;
          const listDeleted = Boolean(storedId && !index.byId.has(storedId));
          if (listDeleted) {
            logger.warn(
              `TaskList ${storedId} no existe en Google para "${objetivo.nombre}", re-vinculando...`,
            );
            objetivo.googleTasksSync = {
              ...(objetivo.googleTasksSync?.toObject?.() || objetivo.googleTasksSync || {}),
              googleTaskListId: null,
            };
          }

          let googleList = this.findGoogleTaskListForObjetivo(
            objetivo,
            index,
            usedGoogleListIds,
          );

          if (!googleList) {
            const createResp = await this.executeWithRetry(
              () => tasksApi.tasklists.insert({
                requestBody: { title: objetivo.nombre },
              }),
              `crear TaskList para objetivo ${objetivo.nombre}`,
              userId,
            );
            googleList = createResp.data;
            index.byId.set(googleList.id, googleList);
            const norm = this.normalizeTitleStrong(googleList.title || '');
            if (norm && !index.byNormTitle.has(norm)) {
              index.byNormTitle.set(norm, googleList);
            }
            this.applyGoogleTaskListSyncToObjetivo(objetivo, googleList);
            await objetivo.save();
            if (listDeleted) {
              await this.detachTareasFromDeletedList(objetivo._id, storedId, googleList.id, userId);
            }
            await this.propagateGoogleTaskListIdToTareas(objetivo._id, googleList.id, userId);
            usedGoogleListIds.add(googleList.id);
            results.created += 1;
            logger.sync(`📁 Creada TaskList "${objetivo.nombre}" en Google`);
            continue;
          }

          this.applyGoogleTaskListSyncToObjetivo(objetivo, googleList);
          await objetivo.save();
          if (listDeleted) {
            await this.detachTareasFromDeletedList(objetivo._id, storedId, googleList.id, userId);
          }
          await this.propagateGoogleTaskListIdToTareas(objetivo._id, googleList.id, userId);
          usedGoogleListIds.add(googleList.id);

          if (!storedId || storedId !== googleList.id) {
            results.linked += 1;
            logger.sync(
              `🔗 Vinculada TaskList existente "${googleList.title}" → objetivo "${objetivo.nombre}"`,
            );
          }

          if (googleList.title !== objetivo.nombre) {
            await this.executeWithRetry(
              () => tasksApi.tasklists.update({
                tasklist: googleList.id,
                requestBody: {
                  title: objetivo.nombre,
                  etag: googleList.etag,
                },
              }),
              `actualizar TaskList ${objetivo.nombre}`,
              userId,
            );
            objetivo.googleTasksSync.lastSyncDate = new Date();
            await objetivo.save();
            results.updated += 1;
            logger.sync(`📝 Actualizada TaskList "${objetivo.nombre}" en Google`);
          }
        } catch (error) {
          console.error(`Error al sincronizar objetivo "${objetivo.nombre}":`, error);
          results.errors.push(`${objetivo.nombre}: ${error.message}`);
        }
      }

      logger.sync(
        `📊 Objetivos↔Listas: ${results.created} creadas, ${results.linked} vinculadas, ${results.updated} actualizadas`,
      );
      return results;
      
    } catch (error) {
      logger.error('Error al sincronizar objetivos con Google Tasks:', error);
      throw error;
    }
  }

  /**
   * Habilita Google Tasks para todas las tareas existentes de un usuario
   */
  async enableGoogleTasksForAllUserTasks(userId) {
    try {
      const { TareaSeries } = await import('../models/index.js');
      // Sus turnos en Foco no tienen fila propia en Google: enviarlos la duplicaría
      const googleSeries = await TareaSeries.find({
        usuario: userId,
        'googleTasksSync.exportInstances': { $ne: true },
      }).select('_id').lean(); // sin `distinct`: la API estricta de MongoDB lo rechaza
      const result = await Tareas.updateMany(
        { 
          usuario: userId,
          $nor: [{ serieId: { $in: googleSeries.map((s) => s._id) }, 'googleTasksSync.googleTaskId': null }],
          objetivo: { $exists: true, $ne: null },
          // No revivir en Google lo cancelado ni lo que se borró allá
          estado: { $ne: 'CANCELADA' },
          'googleTasksSync.deletedInGoogle': { $ne: true },
          $or: [
            { 'googleTasksSync': { $exists: false } },
            { 'googleTasksSync.enabled': false }
          ]
        },
        {
          $set: {
            'googleTasksSync.enabled': true,
            'googleTasksSync.syncStatus': 'pending',
            'googleTasksSync.needsSync': true,
            'googleTasksSync.localVersion': 1
          }
        }
      );
      
      logger.sync(`✅ Habilitadas ${result.modifiedCount} tareas para sincronización con Google Tasks`);
      return result;
    } catch (error) {
      console.error('Error al habilitar Google Tasks para tareas existentes:', error);
      throw error;
    }
  }

  /**
   * Sincronización bidireccional completa con flujo correcto
   */
  async fullSyncWithUser(user, options = {}) {
    if (!user || !user.googleTasksConfig?.enabled) {
      throw new Error('Google Tasks no está habilitado para este usuario');
    }

    // Una sola sync por usuario a la vez: dos en paralelo duplican o se pisan
    const key = String(user._id || user.id);
    if (this.runningSyncs.has(key)) return this.runningSyncs.get(key);
    const run = this.runFullSync(user, options).finally(() => this.runningSyncs.delete(key));
    this.runningSyncs.set(key, run);
    return run;
  }

  async runFullSync(user, options = {}) {
    const userId = user._id || user.id;
    const fullImport = this.shouldFullImportFromGoogle(user, options);
    const runId = randomUUID();
    const startedAt = new Date();

    const results = {
      objetivos: { created: 0, updated: 0, errors: [] },
      tareas: { toGoogle: { success: 0, errors: [] }, fromGoogle: null },
      quotaHit: false,
      metrics: {
        timings: {
          objetivosMs: 0,
          importFromGoogleMs: 0,
          exportToGoogleMs: 0,
          totalMs: 0
        },
        errorsByReason: {},
        batches: {
          concurrency: 0,
          totalBatches: 0,
          processedBatches: 0
        }
      },
      meta: {
        runId,
        startedAt,
        finishedAt: null
      }
    };

    const syncDirection = user.googleTasksConfig?.syncDirection || 'bidirectional';
    const exportToGoogle = syncDirection === 'bidirectional' || syncDirection === 'to_google';
    const importFromGoogle = syncDirection === 'bidirectional' || syncDirection === 'from_google';
    const skippedImport = { created: 0, updated: 0, errors: [], skipped: 0 };
    const skippedExport = { success: 0, errors: [] };

    try {
      this.clearTaskListCache();
      logger.sync(`🔄 Iniciando sincronización completa runId=${runId} para usuario ${userId} (syncDirection=${syncDirection}, fullImport=${fullImport})`);

      let stepT0 = Date.now();

      if (exportToGoogle) {
        logger.sync(`📁 Paso 1: Sincronizando objetivos con TaskLists`);
        results.objetivos = await this.syncObjetivosWithTaskLists(userId);
        results.metrics.timings.objetivosMs = Date.now() - stepT0;
      } else {
        logger.sync(`⏭️ Paso 1 omitido (syncDirection=${syncDirection})`);
        results.objetivos = { created: 0, updated: 0, errors: [] };
      }

      if (importFromGoogle) {
        logger.sync(`📥 Paso 2: Importando desde Google Tasks`);
        stepT0 = Date.now();
        results.tareas.fromGoogle = await this.syncTasksFromGoogle(userId, { fullImport });
        results.metrics.fullImport = fullImport;
        results.metrics.timings.importFromGoogleMs = Date.now() - stepT0;
        // Series ya reconciliadas por TaskList en syncTasksFromGoogle (con mainTasks de Google)
        results.series = results.tareas.fromGoogle?.series || {
          seriesCreated: 0,
          seriesUpdated: 0,
          instancesLinked: 0,
        };
        try {
          results.seriesExpandLocal = await expandAllSeriesForUser(this, userId, { syncToGoogle: false });
          logger.sync(
            `🔁 Instancias locales tras import: ${results.seriesExpandLocal.instancesCreated} nuevas`,
          );
        } catch (expandLocalErr) {
          logger.warn?.(`Expand local tras import: ${expandLocalErr.message}`);
          results.seriesExpandLocal = {
            instancesCreated: 0,
            instancesSynced: 0,
            errors: [expandLocalErr.message],
          };
        }
      } else {
        logger.sync(`⏭️ Paso 2 omitido (syncDirection=${syncDirection})`);
        results.tareas.fromGoogle = skippedImport;
      }

      if (!exportToGoogle) {
        logger.sync(`⏭️ Paso 3 omitido (syncDirection=${syncDirection})`);
        results.tareas.toGoogle = skippedExport;
      } else {
      logger.sync(`📤 Paso 3: Sincronizando tareas locales hacia Google`);

      results.seriesExpand = results.seriesExpandLocal || {
        instancesCreated: 0,
        instancesSynced: 0,
        errors: [],
      };

      const maxTasksPerSync = parseInt(process.env.GTASKS_MAX_TASKS_PER_SYNC || '50', 10);
      const concurrency = parseInt(process.env.GTASKS_CONCURRENCY || '3', 10);
      results.metrics.batches.concurrency = concurrency;

      const tareasQuery = {
        usuario: userId,
        objetivo: { $exists: true, $ne: null },
        'googleTasksSync.enabled': true,
        $or: [
          // Tareas con sincronización pendiente
          { 'googleTasksSync.syncStatus': 'pending' },
          { 'googleTasksSync.syncStatus': 'error' },
          { 'googleTasksSync.needsSync': true },
          // Tareas que NO tienen googleTaskId (nunca se han sincronizado)
          { 'googleTasksSync.googleTaskId': { $exists: false } },
          // Tareas con timeout de sincronización
          { 
            'googleTasksSync.syncStatus': 'syncing',
            'googleTasksSync.syncingStartedAt': { 
              $lt: new Date(Date.now() - 5 * 60 * 1000) // Hace más de 5 minutos
            }
          }
        ]
      };

      // Cola FIFO: primero las más viejas / sin id (fairness bajo backlog)
      const tareasLocales = await Tareas.find(tareasQuery)
        .populate('objetivo')
        .sort({
          'googleTasksSync.googleTaskId': 1, // null/missing first in ascending
          updatedAt: 1,
        })
        .limit(maxTasksPerSync);
      
      logger.sync(`🔄 Procesando hasta ${maxTasksPerSync} tareas (encontradas=${tareasLocales.length}), concurrencia=${concurrency}`);

      // Procesar en lotes con concurrencia limitada
      results.quotaHit = false;
      stepT0 = Date.now();
      const totalBatches = Math.ceil(tareasLocales.length / Math.max(1, concurrency));
      results.metrics.batches.totalBatches = totalBatches;
      for (let i = 0; i < tareasLocales.length; i += concurrency) {
        const batch = tareasLocales.slice(i, i + concurrency);
        logger.sync(`▶️ Lote ${Math.floor(i / concurrency) + 1}: ${batch.length} tareas`);

        const promises = batch.map(async (tarea) => {
          try {
          // Verificar timeout antes de sincronizar
          if (tarea.isSyncTimedOut && tarea.isSyncTimedOut()) {
            logger.warn(`⏰ Limpiando timeout de sincronización para: "${tarea.titulo}"`);
            tarea.clearSyncTimeout();
            await tarea.save();
          }

          await this.syncTaskToGoogle(tarea._id, userId);
          results.tareas.toGoogle.success++;
        } catch (error) {
          const errText = this.formatErrorForLog(error);
          results.tareas.toGoogle.errors.push(`${tarea.titulo}: ${errText}`);
          logger.error(`Error al sincronizar tarea "${tarea.titulo}":`, error);
            if (this.isQuotaError(error)) {
              results.quotaHit = true;
            }
            const reason = this.categorizeError(error);
            results.metrics.errorsByReason[reason] = (results.metrics.errorsByReason[reason] || 0) + 1;
          }
        });

        await Promise.allSettled(promises);
        results.metrics.batches.processedBatches++;
        logger.sync(`✅ Lote ${Math.floor(i / concurrency) + 1} completado. Progreso: ${Math.min(i + concurrency, tareasLocales.length)}/${tareasLocales.length}`);
        if (results.quotaHit) {
          logger.warn('⛔️ Cuota alcanzada. Deteniendo la sincronización del lote actual.');
          break;
        }
      }
      results.metrics.timings.exportToGoogleMs = Date.now() - stepT0;
      }

      // Con import, lastSync ya lo fijó syncTasksFromGoogle (solo si no hubo errores).
      // Un export cortado por cuota no lo afecta: las pendientes se buscan por su marca.
      if (!importFromGoogle && !results.quotaHit) {
        await Users.findByIdAndUpdate(userId, {
          'googleTasksConfig.lastSync': new Date()
        });
      }

      results.meta.finishedAt = new Date();
      results.metrics.timings.totalMs = results.meta.finishedAt.getTime() - results.meta.startedAt.getTime();

      logger.sync(`✅ Sincronización completa finalizada:`);
      logger.sync(`   📁 Objetivos: ${results.objetivos.created} creados, ${results.objetivos.updated} actualizados`);
      logger.sync(`   📤 Tareas a Google: ${results.tareas.toGoogle.success} sincronizadas`);
      logger.sync(`   📥 Tareas desde Google: ${results.tareas.fromGoogle.created} creadas, ${results.tareas.fromGoogle.updated} actualizadas`);
      logger.sync(`   ⏱️ Tiempos(ms): objetivos=${results.metrics.timings.objetivosMs}, import=${results.metrics.timings.importFromGoogleMs}, export=${results.metrics.timings.exportToGoogleMs}, total=${results.metrics.timings.totalMs}`);
      if (results.quotaHit) logger.sync(`   ⛔️ Quota hit durante export; batches procesados=${results.metrics.batches.processedBatches}/${results.metrics.batches.totalBatches}`);

      this.clearTaskListCache();
      return results;
    } catch (error) {
      this.clearTaskListCache();
      console.error('Error en sincronización completa:', error);
      throw error;
    }
  }

  /**
   * Habilita Google Tasks para un usuario
   */
  async enableGoogleTasks(userId, accessToken, refreshToken) {
    await Users.findByIdAndUpdate(userId, {
      'googleTasksConfig.enabled': true,
      'googleTasksConfig.accessToken': accessToken,
      'googleTasksConfig.refreshToken': refreshToken
    });

    // Realizar primera sincronización
    return await this.fullSync(userId);
  }

  /**
   * Obtiene estadísticas de sincronización para un usuario
   */
  async getStats(userId) {
    const user = await Users.findById(userId);
    if (!user || !user.googleTasksConfig.enabled) {
      return {
        enabled: false,
        tasks: { synced: 0, pending: 0, errors: 0, total: 0 },
        lastSync: null
      };
    }

    // Contar tareas por estado de sincronización
    const totalTasks = await Tareas.countDocuments({ usuario: userId });
    const syncedTasks = await Tareas.countDocuments({ 
      usuario: userId, 
      'googleTasksSync.syncStatus': 'synced' 
    });
    const pendingTasks = await Tareas.countDocuments({ 
      usuario: userId, 
      'googleTasksSync.syncStatus': 'pending' 
    });
    const errorTasks = await Tareas.countDocuments({ 
      usuario: userId, 
      'googleTasksSync.syncStatus': 'error' 
    });

    return {
      enabled: true,
      tasks: {
        synced: syncedTasks,
        pending: pendingTasks,
        errors: errorTasks,
        total: totalTasks
      },
      lastSync: user.googleTasksConfig.lastSync
    };
  }

  /**
   * Sincroniza una tarea específica
   */
  async syncSpecificTask(userId, taskId) {
    const tarea = await Tareas.findOne({ _id: taskId, usuario: userId });
    if (!tarea) {
      throw new Error('Tarea no encontrada');
    }

    return await this.syncTaskToGoogle(taskId, userId);
  }

  /**
   * Obtiene las listas de tareas de Google
   */
  async getTaskLists(userId) {
    await this.setUserCredentials(userId);
    const tasksApi = this.getTasksApi(userId);

    try {
      const response = await tasksApi.tasklists.list();
      return response.data.items || [];
    } catch (error) {
      console.error('Error al obtener listas de tareas:', error);
      throw new Error('No se pudieron obtener las listas de tareas de Google');
    }
  }

  // Métodos auxiliares

  /** Evita que pre('save') marque needsSync al persistir cambios importados desde Google. */
  markSaveFromGoogleImport(tarea) {
    tarea.$locals = { ...(tarea.$locals || {}), skipGoogleSyncMark: true };
    // googleTasksSync es Mixed: sin esto los cambios en sitio no se guardan
    if (typeof tarea.markModified === 'function') tarea.markModified('googleTasksSync');
  }

  /**
   * Guarda un import solo si nadie editó la tarea desde que se leyó.
   * Devuelve false si se editó: gana el cambio local y se exporta después.
   */
  async saveGoogleImport(tarea) {
    this.markSaveFromGoogleImport(tarea);
    if (tarea.isNew) {
      await tarea.save();
      return true;
    }
    tarea.$where = { 'googleTasksSync.localVersion': tarea.googleTasksSync?.localVersion ?? null };
    try {
      await tarea.save();
      return true;
    } catch (err) {
      if (err?.name !== 'DocumentNotFoundError') throw err;
      logger.sync(`⏭️ "${tarea.titulo}" cambió localmente durante la sync; se conserva lo local`);
      return false;
    } finally {
      tarea.$where = undefined;
    }
  }

  /**
   * Un export acaba de crear esta tarea en Google y todavía no guardó el id
   * (o lo guardó después de leer el lote): importarla crearía un duplicado.
   */
  async isBeingExportedNow(userId, googleTaskId, titulo) {
    return Boolean(await Tareas.exists({
      usuario: userId,
      $or: [
        { 'googleTasksSync.googleTaskId': googleTaskId },
        {
          titulo,
          'googleTasksSync.googleTaskId': null,
          'googleTasksSync.syncingStartedAt': { $gt: new Date(Date.now() - 5 * 60 * 1000) },
        },
      ],
    }));
  }

  hasLocalPendingGoogleSync(tarea) {
    const sync = tarea?.googleTasksSync || {};
    return sync.needsSync === true || sync.syncStatus === 'pending';
  }

  /** Soft-unlink solo si el id ya no está en Google y no hay export local pendiente. */
  shouldSoftUnlinkMissingFromGoogle(tarea, googleMainIds) {
    const gtid = tarea?.googleTasksSync?.googleTaskId;
    if (!gtid || googleMainIds?.has?.(gtid)) return false;
    if (this.hasLocalPendingGoogleSync(tarea)) return false;
    return true;
  }

  sameLocalCalendarDay(a, b) {
    const da = a?.fechaVencimiento || a?.fechaInicio;
    const db = b?.fechaVencimiento || b?.fechaInicio;
    if (!da && !db) return true;
    if (!da || !db) return false;
    const A = da instanceof Date ? da : new Date(da);
    const B = db instanceof Date ? db : new Date(db);
    if (Number.isNaN(A.getTime()) || Number.isNaN(B.getTime())) return false;
    return A.getFullYear() === B.getFullYear()
      && A.getMonth() === B.getMonth()
      && A.getDate() === B.getDate();
  }

  isEmptyLocalTaskShell(tarea) {
    return !(tarea?.subtareas?.length)
      && !String(tarea?.descripcion || '').trim();
  }

  /** Full-import dedupe: solo shells vacíos del mismo día que el keeper. */
  shouldRemoveLocalTitleDedupeCandidate(keep, candidate) {
    if (!keep || !candidate) return false;
    if (!this.isEmptyLocalTaskShell(candidate)) return false;
    return this.sameLocalCalendarDay(keep, candidate);
  }

  statusDiffersFromGoogle(tarea, googleTask) {
    const googleCompleted = googleTask?.status === 'completed';
    const localCompleted =
      Boolean(tarea.completada)
      || String(tarea.estado || '').toUpperCase() === 'COMPLETADA';
    return googleCompleted !== localCompleted;
  }

  shouldRefreshGoogleDueDate(tarea, googleTask) {
    if (this.hasLocalPendingGoogleSync(tarea)) return false;
    if (!googleTask?.due) return false;
    const due = Tareas.parseGoogleDueDate(googleTask.due);
    if (!due) return false;
    const local = tarea.fechaVencimiento || tarea.fechaInicio;
    if (!local) return true;
    const localDt = local instanceof Date ? local : new Date(local);
    if (Number.isNaN(localDt.getTime())) return true;
    return Math.abs(localDt.getTime() - due.getTime()) > 60_000;
  }

  shouldRefreshGoogleNotes(tarea, googleTask) {
    if (this.hasLocalPendingGoogleSync(tarea)) return false;
    const googleNotes = String(googleTask?.notes || '');
    if (!googleNotes.trim()) return false;

    const localNotes = String(tarea.descripcion || '');
    const googleRrule = resolveRruleFromNotes(googleNotes);
    const localRrule = resolveRruleFromNotes(localNotes);
    if (googleRrule && googleRrule !== localRrule) return true;

    const googleHint = inferRecurrenceFromGoogleNotes(googleNotes);
    const localHint = inferRecurrenceFromGoogleNotes(localNotes);
    if (googleHint && googleHint !== localHint) return true;

    const cleanedGoogle = cleanDescriptionFromGoogleNotes(googleNotes);
    if (cleanedGoogle !== localNotes.trim()) return true;

    return false;
  }

  shouldRefreshGoogleStatus(tarea, googleTask) {
    return this.statusDiffersFromGoogle(tarea, googleTask);
  }

  /** Import de título/notas/due (no incluye status — se maneja aparte). */
  shouldImportContentFromGoogle(tarea, googleTask) {
    if (this.hasLocalPendingGoogleSync(tarea)) return false;
    return (
      this.shouldApplyGoogleUpdate(tarea, googleTask)
      || this.shouldRefreshGoogleDueDate(tarea, googleTask)
      || this.shouldRefreshGoogleNotes(tarea, googleTask)
    );
  }

  shouldImportFromGoogle(tarea, googleTask) {
    if (this.hasLocalPendingGoogleSync(tarea)) {
      return this.shouldApplyGoogleDueDespitePending(tarea, googleTask);
    }
    return (
      this.shouldImportContentFromGoogle(tarea, googleTask)
      || this.shouldRefreshGoogleStatus(tarea, googleTask)
    );
  }

  /** Solo estado completado/pendiente + metadatos Google (sin due). */
  applyGoogleStatusFromGoogle(tarea, googleTask, { preservePendingExport = false } = {}) {
    if (!tarea.googleTasksSync) tarea.googleTasksSync = {};
    const googleDone = googleTask.status === 'completed' || googleTask.hidden === true;
    tarea.completada = googleDone;
    tarea.estado = googleDone ? 'COMPLETADA' : 'PENDIENTE';
    tarea.googleTasksSync.googleTaskId = googleTask.id;
    tarea.googleTasksSync.updated = googleTask.updated
      ? new Date(googleTask.updated)
      : new Date();
    tarea.googleTasksSync.completed = googleTask.completed
      ? new Date(googleTask.completed)
      : null;
    tarea.googleTasksSync.enabled = true;
    if (!preservePendingExport) {
      tarea.googleTasksSync.syncStatus = 'synced';
      tarea.googleTasksSync.needsSync = false;
      tarea.googleTasksSync.syncingStartedAt = null;
    }
  }

  /** Estado, due y metadatos Google en import (omitir due si hasLocalPendingGoogleSync). */
  applyGoogleStatusAndDue(tarea, googleTask) {
    this.applyGoogleStatusFromGoogle(tarea, googleTask, { preservePendingExport: false });
    this.applyGoogleDueFromGoogle(tarea, googleTask);
  }

  /** Pendiente y sin fecha en Google: en Foco es una tarea del backlog. */
  isGoogleBacklogTask(googleTask) {
    return googleTask?.status === 'needsAction' && !googleTask.due && !googleTask.hidden;
  }

  applyGoogleDueFromGoogle(tarea, googleTask) {
    if (this.isGoogleBacklogTask(googleTask)) {
      tarea.fechaInicio = null;
      tarea.fechaFin = null;
      tarea.fechaVencimiento = null;
      tarea.googleTasksSync.hasTimedSchedule = false;
      return;
    }
    if (!googleTask?.due) return;
    const dueDate = Tareas.parseGoogleDueDate(googleTask.due);
    if (dueDate && typeof tarea.recordGoogleDueSnapshot === 'function') {
      tarea.recordGoogleDueSnapshot(dueDate);
    }
    mergeGoogleDueWithLocalSchedule(tarea, googleTask.due);
    if (googleTask.updated) {
      if (!tarea.googleTasksSync) tarea.googleTasksSync = {};
      tarea.googleTasksSync.updated = new Date(googleTask.updated);
    }
  }

  googleDueDiffersFromLocal(tarea, googleTask) {
    const local = tarea.fechaVencimiento || tarea.fechaInicio;
    if (this.isGoogleBacklogTask(googleTask)) return Boolean(local);
    if (!googleTask?.due) return false;
    const due = Tareas.parseGoogleDueDate(googleTask.due);
    if (!due) return false;
    if (!local) return true;
    const localDt = local instanceof Date ? local : new Date(local);
    if (Number.isNaN(localDt.getTime())) return true;
    return appDay(localDt) !== appDay(due);
  }

  /** Due de Google avanza aunque haya export local pendiente (p. ej. recurrente completada en Google). */
  shouldApplyGoogleDueDespitePending(tarea, googleTask) {
    if (!this.googleDueDiffersFromLocal(tarea, googleTask)) return false;
    // Entrar o salir del backlog en Foco es una decisión: Google todavía no la conoce
    if (!googleTask.due || !(tarea.fechaVencimiento || tarea.fechaInicio)) return false;
    const googleUpdated = googleTask.updated ? new Date(googleTask.updated) : null;
    if (!googleUpdated || Number.isNaN(googleUpdated.getTime())) return true;
    const syncUpdated = tarea.googleTasksSync?.updated
      ? new Date(tarea.googleTasksSync.updated)
      : null;
    if (!syncUpdated || Number.isNaN(syncUpdated.getTime())) return true;
    return googleUpdated.getTime() > syncUpdated.getTime();
  }

  /**
   * Google Tasks API deja recurrentes como completed+hidden sin exponer la próxima
   * ocurrencia. La fila completada se conserva y se agrega solo la siguiente.
   */
  async rollForwardCompletedGoogleRecurring(tarea, userId) {
    if (!tarea) return null;
    try {
      const { TareaSeries } = await import('../models/index.js');
      const { buildGoogleSerieKey } = await import('../utils/recurrenceUtils.js');
      const { adoptSerieByTitle, generateNextSerieInstance, isWithinRollWindow } = await import('./googleTasksRecurrenceService.js');

      let serie = null;
      if (tarea.serieId) {
        serie = await TareaSeries.findOne({ _id: tarea.serieId, usuario: userId });
      }
      const listId = tarea.googleTasksSync?.googleTaskListId;
      if (!serie && listId) {
        const gtid = tarea.googleTasksSync?.googleTaskId || null;
        const key = buildGoogleSerieKey(listId, tarea.titulo, gtid);
        serie = await TareaSeries.findOne({ usuario: userId, googleSerieKey: key });
        if (!serie && gtid) {
          const legacyKey = buildGoogleSerieKey(listId, tarea.titulo);
          serie = await TareaSeries.findOne({ usuario: userId, googleSerieKey: legacyKey });
          if (serie) {
            serie.googleSerieKey = key;
            await serie.save();
          }
        }
        // Solo una fila reciente continúa la serie; el historial viejo no la mueve de día
        if (!serie && isWithinRollWindow(tarea.fechaVencimiento || tarea.fechaInicio, 'FREQ=WEEKLY')) {
          serie = await adoptSerieByTitle(userId, tarea);
        }
      }

      if (!serie) return null;

      // Una fila completada hace tiempo no revive una serie ya apagada
      if (!serie.activa && !isWithinRollWindow(tarea.fechaVencimiento || tarea.fechaInicio, serie.rrule)) {
        return null;
      }
      if (String(tarea.serieId || '') !== String(serie._id)) {
        tarea.serieId = serie._id;
        await this.saveGoogleImport(tarea);
      }

      // No empujar a Google aquí: la API ya marcó completed+hidden; solo agenda local.
      const next = await generateNextSerieInstance(this, tarea, userId, { syncToGoogle: false });
      if (next) {
        logger.sync(
          `➡️ Roll-forward local tras complete Google: "${tarea.titulo}" → ${next.fechaVencimiento?.toISOString?.() || ''}`,
        );
      }
      return next;
    } catch (err) {
      logger.warn?.(`rollForwardCompletedGoogleRecurring: ${err.message}`);
      return null;
    }
  }

  /**
   * Tras importar needsAction + nuevo due, reactivar TareaSeries inactiva y vincular ancla.
   */
  async reactivateSerieAfterGoogleRollForward(tarea, userId) {
    if (!tarea || tarea.completada || String(tarea.estado || '').toUpperCase() === 'COMPLETADA') {
      return;
    }
    // En el backlog no hay turno: su serie se detuvo a propósito
    if (!tarea.fechaInicio && !tarea.fechaVencimiento) return;
    try {
      const { TareaSeries } = await import('../models/index.js');
      const { buildGoogleSerieKey } = await import('../utils/recurrenceUtils.js');
      const listId = tarea.googleTasksSync?.googleTaskListId;
      if (!listId) return;

      let serie = null;
      if (tarea.serieId) {
        serie = await TareaSeries.findOne({ _id: tarea.serieId, usuario: userId });
      }
      if (!serie) {
        const gtid = tarea.googleTasksSync?.googleTaskId || null;
        const key = buildGoogleSerieKey(listId, tarea.titulo, gtid);
        serie = await TareaSeries.findOne({ usuario: userId, googleSerieKey: key });
        if (!serie && gtid) {
          const legacyKey = buildGoogleSerieKey(listId, tarea.titulo);
          serie = await TareaSeries.findOne({ usuario: userId, googleSerieKey: legacyKey });
          if (serie) {
            serie.googleSerieKey = key;
            await serie.save();
          }
        }
      }
      if (!serie || serie.detenida) return;

      let dirty = false;
      if (!serie.activa) {
        serie.activa = true;
        dirty = true;
      }
      if (String(tarea.serieId || '') !== String(serie._id)) {
        tarea.serieId = serie._id;
        await this.saveGoogleImport(tarea);
      }
      if (dirty) {
        await serie.save();
        logger.sync(`🔁 Serie reactivada tras roll-forward Google: "${serie.titulo}"`);
      }
    } catch (err) {
      logger.warn?.(`reactivateSerieAfterGoogleRollForward: ${err.message}`);
    }
  }

  /**
   * Fetch puntual de tareas locales COMPLETADA con googleTaskId — el incremental las omite.
   * needsAction en una serie no reabre la ocurrencia ya hecha: se mantiene completa y se agenda la siguiente.
   */
  async refreshStaleCompletedGoogleAnchors(userId, taskListId, objetivoId, existingByGoogleId) {
    const stale = await Tareas.find({
      usuario: userId,
      objetivo: objetivoId,
      'googleTasksSync.googleTaskListId': taskListId,
      'googleTasksSync.googleTaskId': { $exists: true, $ne: null },
      $or: [
        { completada: true },
        { estado: 'COMPLETADA' },
      ],
      // Las recientes primero: una lista con cientos de completadas las dejaba fuera del límite
    }).sort({ fechaVencimiento: -1 }).limit(80);

    if (!stale.length) return 0;

    const tasksApi = this.getTasksApi(userId);
    let updated = 0;

    for (const tarea of stale) {
      const googleTaskId = tarea.googleTasksSync?.googleTaskId;
      if (!googleTaskId) continue;
      // Completada en Foco y sin exportar todavía: Google está atrasado, no reabrir
      if (this.hasLocalPendingGoogleSync(tarea)) continue;
      // Ya procesada en el lote incremental
      if (existingByGoogleId?.has(googleTaskId)) continue;

      try {
        const res = await this.executeWithRetry(
          () => tasksApi.tasks.get({
            tasklist: taskListId,
            task: googleTaskId,
            // fields omitidos: el cliente a veces rompe con fields parciales
          }),
          `refrescar ancla ${tarea.titulo}`,
          userId,
        );
        const googleTask = res?.data;
        if (!googleTask || googleTask.deleted) continue;

        if (googleTask.status === 'completed' || googleTask.hidden) {
          const rolled = await this.rollForwardCompletedGoogleRecurring(tarea, userId);
          if (rolled) {
            existingByGoogleId?.set(googleTaskId, rolled);
            updated += 1;
          }
          continue;
        }

        if (await this.keepCompletedOccurrenceAndSpawnNext(tarea, googleTask, userId)) {
          existingByGoogleId?.set(googleTaskId, tarea);
          updated += 1;
          continue;
        }

        this.applyNotesFromGoogle(tarea, googleTask);
        this.applyGoogleStatusAndDue(tarea, googleTask);
        if (!(await this.saveGoogleImport(tarea))) continue;
        existingByGoogleId?.set(googleTaskId, tarea);
        await this.reactivateSerieAfterGoogleRollForward(tarea, userId);
        updated += 1;
        logger.sync(
          `🔄 Ancla recurrente reabierta desde Google: "${tarea.titulo}" → ${tarea.fechaVencimiento?.toISOString?.() || ''}`,
        );
      } catch (err) {
        if (err?.code === 404 || err?.response?.status === 404) continue;
        logger.warn?.(`refreshStaleCompletedGoogleAnchors "${tarea.titulo}": ${err.message}`);
      }
    }

    return updated;
  }

  /**
   * Google reabre la misma fila con un due posterior. La ocurrencia local ya hecha
   * se queda completa y solo se agrega la siguiente.
   */
  async keepCompletedOccurrenceAndSpawnNext(tarea, googleTask, userId) {
    const localDone = Boolean(tarea?.completada)
      || String(tarea?.estado || '').toUpperCase() === 'COMPLETADA';
    if (!localDone || !tarea?.serieId) return false;
    if (googleTask?.status === 'completed' || googleTask?.hidden) return false;
    await this.rollForwardCompletedGoogleRecurring(tarea, userId);
    return true;
  }

  /**
   * Si el ancla quedó parada encima de la próxima ocurrencia (mismo horario),
   * la devolvemos un turno atrás para no pisar la fila nueva.
   */
  async pullAnchorBackFromDuplicateNext(tarea, userId) {
    if (!tarea?.serieId || tarea.googleTasksSync?.localOccurrence) return false;
    const startRaw = tarea.fechaInicio || tarea.fechaVencimiento;
    const start = startRaw instanceof Date ? new Date(startRaw) : new Date(startRaw || 0);
    if (Number.isNaN(start.getTime())) return false;

    const { TareaSeries } = await import('../models/index.js');
    const { expandSerie } = await import('../utils/recurrenceUtils.js');
    const dup = await Tareas.findOne({
      usuario: userId,
      serieId: tarea.serieId,
      _id: { $ne: tarea._id },
      estado: { $ne: 'CANCELADA' },
      fechaInicio: start,
    });
    if (!dup) return false;

    const serie = await TareaSeries.findOne({ _id: tarea.serieId, usuario: userId });
    if (!serie?.rrule) return false;
    const from = new Date(start);
    from.setDate(from.getDate() - 45);
    const to = new Date(start.getTime() - 60 * 1000);
    const occ = expandSerie(serie.rrule, new Date(serie.dtstart), from, to);
    if (!occ.length) return false;

    const sameDay = (a, b) => a.getFullYear() === b.getFullYear()
      && a.getMonth() === b.getMonth()
      && a.getDate() === b.getDate();
    const prevOcc = [...occ].reverse().find((d) => !sameDay(new Date(d), start));
    if (!prevOcc) return false;
    const prev = new Date(prevOcc);
    prev.setHours(start.getHours(), start.getMinutes(), start.getSeconds(), 0);
    const prevEndRaw = tarea.fechaFin || tarea.fechaVencimiento;
    const prevEnd = prevEndRaw instanceof Date ? prevEndRaw : new Date(prevEndRaw || start);
    const duration = prevEnd.getTime() - start.getTime();
    tarea.fechaInicio = prev;
    const nextEnd = duration > 0 ? new Date(prev.getTime() + duration) : prev;
    tarea.fechaVencimiento = nextEnd;
    if (tarea.fechaFin) tarea.fechaFin = duration > 0 ? nextEnd : undefined;
    return true;
  }

  /**
   * El list incremental no trae tareas completed+hidden si Google.updated es viejo.
   * Esas filas quedan PENDIENTE en Foco (RETRASADAS) aunque el usuario las marcó hechas.
   */
  async refreshPendingAnchorsCompletedInGoogle(userId, taskListId, objetivoId, existingByGoogleId) {
    const startOfTomorrow = new Date();
    startOfTomorrow.setHours(0, 0, 0, 0);
    startOfTomorrow.setDate(startOfTomorrow.getDate() + 1);

    const pending = await Tareas.find({
      usuario: userId,
      objetivo: objetivoId,
      'googleTasksSync.googleTaskListId': taskListId,
      'googleTasksSync.googleTaskId': { $exists: true, $ne: null },
      completada: { $ne: true },
      estado: { $nin: ['COMPLETADA', 'CANCELADA'] },
      $or: [
        { fechaVencimiento: { $lt: startOfTomorrow } },
        { fechaInicio: { $lt: startOfTomorrow } },
        { fechaVencimiento: null, fechaInicio: null }, // backlog
      ],
    }).limit(60);

    if (!pending.length) return 0;

    const tasksApi = this.getTasksApi(userId);
    let updated = 0;

    for (const tarea of pending) {
      const googleTaskId = tarea.googleTasksSync?.googleTaskId;
      if (!googleTaskId || existingByGoogleId?.has(googleTaskId)) continue;
      // Reabierta en Foco y sin exportar todavía: no volver a cerrarla
      if (this.hasLocalPendingGoogleSync(tarea)) continue;

      try {
        const res = await this.executeWithRetry(
          () => tasksApi.tasks.get({ tasklist: taskListId, task: googleTaskId }),
          `estado Google de ${tarea.titulo}`,
          userId,
        );
        const googleTask = res?.data;
        if (!googleTask || googleTask.deleted) continue;

        const googleDone = googleTask.status === 'completed' || googleTask.hidden;
        if (!googleDone) continue;

        await this.pullAnchorBackFromDuplicateNext(tarea, userId);
        this.applyGoogleStatusFromGoogle(tarea, googleTask, { preservePendingExport: false });
        if (!(await this.saveGoogleImport(tarea))) continue;
        existingByGoogleId?.set(googleTaskId, tarea);
        await this.rollForwardCompletedGoogleRecurring(tarea, userId);
        updated += 1;
        logger.sync(
          `✅ Ocurrencia cerrada desde Google (sigue la próxima): "${tarea.titulo}"`,
        );
      } catch (err) {
        if (err?.code === 404 || err?.response?.status === 404) continue;
        logger.warn?.(`refreshPendingAnchorsCompletedInGoogle "${tarea.titulo}": ${err.message}`);
      }
    }

    return updated;
  }

  /** Tareas desvinculadas antes del fix quedaban visibles en RETRASADAS — archivarlas. */
  async repairPreviouslyUnlinkedTasks(userId) {
    const stale = await Tareas.find({
      usuario: userId,
      'googleTasksSync.syncStatus': 'unlinked',
      estado: { $ne: 'CANCELADA' },
    });
    let repaired = 0;
    for (const t of stale) {
      t.estado = 'CANCELADA';
      t.completada = false;
      if (await this.saveGoogleImport(t)) repaired += 1;
    }
    return repaired;
  }

  shouldApplyGoogleUpdate(tarea, googleTask) {
    const sync = tarea.googleTasksSync || {};
    if (sync.needsSync === true || sync.syncStatus === 'pending') {
      return false;
    }
    // Solo si ya hubo un export que marcó lastSyncedLocalVersion (datos legacy: null → LWW por fecha)
    if (sync.lastSyncedLocalVersion != null) {
      const localVer = Number(sync.localVersion) || 0;
      const syncedVer = Number(sync.lastSyncedLocalVersion) || 0;
      if (localVer > syncedVer) {
        return false;
      }
    }
    const googleUpdated = googleTask.updated ? new Date(googleTask.updated) : null;
    if (!googleUpdated || Number.isNaN(googleUpdated.getTime())) {
      return true;
    }
    const localTimes = [sync.updated, tarea.updatedAt]
      .filter(Boolean)
      .map((d) => new Date(d).getTime())
      .filter((t) => !Number.isNaN(t));
    if (localTimes.length === 0) {
      return true;
    }
    return googleUpdated.getTime() >= Math.max(...localTimes);
  }

  parseSubtasksFromNotes(notes) {
    const descripcion = this.extractDescriptionFromNotes(notes || '');
    const subtareas = [];
    if (!notes) {
      return { descripcion, subtareas };
    }

    const lines = String(notes).split('\n');
    let inSubtasksBlock = false;
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed === 'Subtareas:') {
        inSubtasksBlock = true;
        continue;
      }
      if (!inSubtasksBlock || !trimmed) {
        continue;
      }
      const completed = /^[☑✓]/.test(trimmed);
      const pending = /^[☐○]/.test(trimmed);
      if (completed || pending) {
        const titulo = trimmed.replace(/^[☐☑○✓]\s*/, '').trim();
        if (titulo) {
          subtareas.push({ titulo, completada: completed });
        }
      }
    }
    return { descripcion, subtareas };
  }

  applyNotesFromGoogle(tarea, googleTask) {
    const localPending = this.hasLocalPendingGoogleSync(tarea);
    const prevTimed = Boolean(tarea.googleTasksSync?.hasTimedSchedule);
    const prevNeedsSync = tarea.googleTasksSync?.needsSync;
    const prevSyncStatus = tarea.googleTasksSync?.syncStatus;

    const notes = googleTask.notes || '';
    const parsed = this.parseSubtasksFromNotes(notes);
    parsed.descripcion = cleanDescriptionFromGoogleNotes(notes);
    tarea.updateFromGoogleTask(googleTask, parsed);

    const schedule = parseScheduleFromNotes(notes);
    if (!tarea.googleTasksSync) tarea.googleTasksSync = {};

    const recurrenceHint = inferRecurrenceFromGoogleNotes(notes)
      || resolveRruleFromNotes(notes);
    if (recurrenceHint) {
      tarea.googleTasksSync.recurrenceHint = recurrenceHint;
    }

    if (schedule?.fechaInicio) {
      // Con export local pendiente no pisar el horario que acaba de arrastrar el usuario
      if (!localPending) {
        tarea.fechaInicio = schedule.fechaInicio;
        const end = schedule.fechaFin || schedule.fechaInicio;
        tarea.fechaVencimiento = end;
        if (schedule.fechaFin) tarea.fechaFin = schedule.fechaFin;
      }
      tarea.googleTasksSync.hasTimedSchedule = true;
    } else if (!localPending) {
      // Sin Horario Attadia en notes de Google: limpiar flag sticky
      tarea.googleTasksSync.hasTimedSchedule = false;
    } else {
      tarea.googleTasksSync.hasTimedSchedule = prevTimed;
    }

    // updateFromGoogleTask limpia needsSync; restaurar si el export local sigue pendiente
    if (localPending) {
      tarea.googleTasksSync.needsSync = prevNeedsSync;
      tarea.googleTasksSync.syncStatus = prevSyncStatus;
    }
  }

  buildTaskNotes(tarea, rrule = null) {
    let baseDescription = this.extractDescriptionFromNotes(tarea.descripcion || '');
    let notes = baseDescription || '';

    if (tarea.subtareas && tarea.subtareas.length > 0) {
      notes += '\n\nSubtareas:\n';
      tarea.subtareas.forEach(subtarea => {
        const marker = subtarea.completada ? '☑' : '☐';
        notes += `${marker} ${subtarea.titulo}\n`;
      });
    }

    if (rrule) {
      notes = appendRecurrenceToNotes(notes, rrule);
    }

    if (tarea.googleTasksSync?.hasTimedSchedule && tarea.fechaInicio) {
      const start = tarea.fechaInicio instanceof Date
        ? tarea.fechaInicio
        : new Date(tarea.fechaInicio);
      const endRaw = tarea.fechaFin || tarea.fechaVencimiento;
      const end = endRaw instanceof Date ? endRaw : (endRaw ? new Date(endRaw) : null);
      if (end && !Number.isNaN(start.getTime()) && isTimedScheduleInstant(start, end)) {
        notes = appendScheduleToNotes(notes, start, end);
      }
    }

    if (notes.length > 7000) {
      notes = notes.slice(0, 7000);
    }

    return notes;
  }

  extractDescriptionFromNotes(notes) {
    if (!notes) return '';

    const { descripcionSinRecurrencia } = parseRecurrenceFromNotes(notes);
    const lines = (descripcionSinRecurrencia || notes).split('\n');
    const endMarkers = ['Subtareas:', 'Objetivo:', 'Proyecto:', 'Recurrencia:', 'Horario Attadia:', '---'];
    
    let description = '';
    for (const line of lines) {
      if (endMarkers.some(marker => line.startsWith(marker))) {
        break;
      }
      description += line + '\n';
    }
    
    return description.trim();
  }


  mapEstadoToGoogleStatus(estado) {
    switch (estado) {
      case 'COMPLETADA':
        return 'completed';
      default:
        return 'needsAction';
    }
  }

  mapGoogleStatusToEstado(status) {
    switch (status) {
      case 'completed':
        return 'COMPLETADA';
      default:
        return 'PENDIENTE';
    }
  }

  /** Normaliza due de Google (date-only o RFC3339) a YYYY-MM-DD para comparar. */
  normalizeDueForCompare(due) {
    if (due == null || due === '') return '';
    const raw = String(due).trim();
    const dayMatch = raw.match(/^(\d{4}-\d{2}-\d{2})/);
    if (dayMatch) return dayMatch[1];
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return '';
    return d.toISOString().slice(0, 10);
  }

  /**
   * Compara campos relevantes para evitar PATCH innecesario.
   * Incluye due: sin él, moves all-day (solo cambian el día) se omiten.
   */
  equalsForPatch(remote, local) {
    const pick = (o) => ({
      title: o?.title || '',
      status: o?.status || '',
      notes: o?.notes || '',
      due: this.normalizeDueForCompare(o?.due),
    });
    const a = pick(remote);
    const b = pick(local);
    return a.title === b.title
      && a.status === b.status
      && a.notes === b.notes
      && a.due === b.due;
  }

  /**
   * Elimina una tarea en Google Tasks
   */
  async deleteGoogleTask(userId, taskListId, taskId) {
    await this.setUserCredentials(userId);
    const tasksApi = this.getTasksApi(userId);
    const taskList = taskListId || (await this.getOrCreateDefaultTaskList(userId)).id;
    await this.executeWithRetry(
      () => tasksApi.tasks.delete({ tasklist: taskList, task: taskId }),
      `eliminar tarea ${taskId}`,
      userId
    );
  }

  /**
   * Actualiza el título de una tarea en Google Tasks
   */
  async updateGoogleTaskTitle(userId, taskListId, taskId, title) {
    await this.setUserCredentials(userId);
    const tasksApi = this.getTasksApi(userId);
    const taskList = taskListId || (await this.getOrCreateDefaultTaskList(userId)).id;
    await this.executeWithRetry(
      () => tasksApi.tasks.patch({
        tasklist: taskList,
        task: taskId,
        requestBody: { title },
        fields: 'id,title,updated'
      }),
      `actualizar título de tarea ${taskId}`,
      userId
    );
  }

  /**
   * Limpia tokens inválidos de todos los usuarios
   */
  async cleanupInvalidTokens() {
    try {
      logger.sync('🧹 Iniciando limpieza de tokens inválidos...');
      
      const users = await Users.find({
        'googleTasksConfig.enabled': true,
        'googleTasksConfig.accessToken': { $exists: true, $ne: null }
      });

      let cleanedCount = 0;
      let validCount = 0;

      for (const user of users) {
        try {
          const uid = String(user._id);
          await this.setUserCredentials(uid);
          const tasksApi = this.getTasksApi(uid);
          await tasksApi.tasklists.list();
          validCount++;
          
        } catch (error) {
          if (error.message?.includes('invalid_grant') || 
              error.response?.data?.error === 'invalid_grant') {
            
            logger.warn(`🔑 Limpiando tokens inválidos para usuario ${user.email}`);
            
            await Users.findByIdAndUpdate(user._id, {
              'googleTasksConfig.enabled': false,
              'googleTasksConfig.accessToken': null,
              'googleTasksConfig.refreshToken': null,
              'googleTasksConfig.lastSync': null,
              'googleTasksConfig.tokenError': 'invalid_grant',
              'googleTasksConfig.tokenErrorDate': new Date()
            });
            
            cleanedCount++;
          }
        }
      }

      logger.sync(`✅ Limpieza completada: ${validCount} tokens válidos, ${cleanedCount} tokens limpiados`);
      return { validCount, cleanedCount };
      
    } catch (error) {
      logger.error('Error en limpieza de tokens:', error);
      throw error;
    }
  }

  /**
   * Limpia un título básicamente - solo espacios y caracteres extraños
   */
  cleanTitle(rawTitle) {
    if (!rawTitle) return 'Tarea importada';
    let title = String(rawTitle).trim();
    
    // Remover prefijos entre corchetes (p.ej. [Proyecto], [Mis tareas])
    title = title.replace(/^\s*(\[[^\]]+\]\s*)+/g, '').trim();
    // Remover ocurrencias intermedias redundantes de corchetes aislados
    title = title.replace(/\s+(\[[^\]]+\])\s+/g, ' ').trim();
    
    // Limpiar espacios múltiples
    title = title.replace(/\s{2,}/g, ' ').trim();
    
    if (!title) {
      return 'Tarea importada';
    }
    
    return title;
  }

  /**
   * Normaliza un título de forma fuerte para comparaciones (no para mostrar)
   */
  normalizeTitleStrong(raw) {
    if (!raw) return '';
    let s = String(raw).toLowerCase().trim();
    // quitar prefijos entre corchetes, p.ej [Salud]
    s = s.replace(/\[[^\]]+\]\s*/g, '');
    // remover diacríticos
    s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    // colapsar espacios
    s = s.replace(/\s{2,}/g, ' ').trim();
    return s;
  }
}

export default new GoogleTasksService();
