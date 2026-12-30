import { BaseController } from './BaseController.js';
import { Tareas, Subtareas, Objetivos, Users } from '../models/index.js';
import { resolveNewTaskGoogleSync } from '../utils/googleTasksDefault.js';
import mongoose from 'mongoose';

class TareasController extends BaseController {
  constructor() {
    super(Tareas, {
      searchFields: ['titulo', 'descripcion'],
      defaultPopulate: [
        {
          path: 'objetivo',
          select: 'nombre descripcion estado',
        },
        {
          path: 'serieId',
          select: 'rrule activa dtstart',
        },
        {
          path: 'owners',
          select: 'nombre email',
        },
      ],
    });

    // Bind de los métodos al contexto de la instancia
    this.getByObjetivo = this.getByObjetivo.bind(this);
    this.getAllAdmin = this.getAllAdmin.bind(this);
    this.getAdminStats = this.getAdminStats.bind(this);
    this.updateSubtareas = this.updateSubtareas.bind(this);
    this.addSubtarea = this.addSubtarea.bind(this);
    this.removeSubtarea = this.removeSubtarea.bind(this);
    this.create = this.create.bind(this);
    this.update = this.update.bind(this);
    this.updateEstado = this.updateEstado.bind(this);
    this.getAgenda = this.getAgenda.bind(this);
    this.getList = this.getList.bind(this);
    this.delete = this.delete.bind(this);
  }

  isGoogleCalendarReadonly(item) {
    return String(item?.tipo || '').toUpperCase() === 'EVENTO'
      && Boolean(item?.googleCalendarSync?.googleEventId);
  }

  /**
   * El cliente puede tener una copia vieja de googleTasksSync (sin googleTaskId recién
   * asignado, o con la lista del objetivo nuevo). Solo se aceptan sus preferencias.
   */
  keepClientGoogleSyncFields(body) {
    if (!body) return;
    const incoming = {
      ...(body.googleTasksSync && typeof body.googleTasksSync === 'object' ? body.googleTasksSync : {}),
    };
    delete body.googleTasksSync;
    Object.keys(body).forEach((key) => {
      if (!key.startsWith('googleTasksSync.')) return;
      incoming[key.slice('googleTasksSync.'.length)] = body[key];
      delete body[key];
    });
    const allowed = {};
    if (incoming.enabled !== undefined) allowed.enabled = Boolean(incoming.enabled);
    if (incoming.hasTimedSchedule !== undefined) {
      allowed.hasTimedSchedule = Boolean(incoming.hasTimedSchedule);
    }
    if (incoming.needsSync === true) allowed.needsSync = true;
    if (Object.keys(allowed).length > 0) body.googleTasksSync = allowed;
  }

  /**
   * Un turno que solo se dibujaba (`virtual:…`) pasa a ser una tarea antes de cambiarlo. La
   * respuesta lleva su `virtualId`, para que la lista reemplace esa fila.
   */
  async useRealOccurrence(req, res, next) {
    const virtualId = req.params.id;
    if (!virtualId.startsWith('virtual:')) return next();
    try {
      const { materializeVirtualOccurrence } = await import('../services/googleTasksRecurrenceService.js');
      const tarea = await materializeVirtualOccurrence(req.user.id, virtualId);
      if (!tarea) return res.status(404).json({ error: 'Ese turno ya no existe en la serie' });
      req.params.id = String(tarea._id);
      // Dibujado no llevaba sync: que ese `false` no apague la que tiene al crearse
      if (req.body.googleTasksSync?.enabled === false) delete req.body.googleTasksSync.enabled;
      const send = res.json.bind(res);
      res.json = (body) => send(body?._id ? { ...(body.toJSON?.() ?? body), virtualId } : body);
      return next();
    } catch (error) {
      console.error('Error al crear el turno:', error);
      return res.status(500).json({ error: error.message });
    }
  }

  /** La tarea como la lista: con la repetición que le corresponde. */
  async toTaskResponse(tarea) {
    const { withRecurrence } = await import('../utils/calendarVirtualUtils.js');
    const [doc] = await withRecurrence(tarea.usuario?._id || tarea.usuario, [tarea.toJSON()]);
    return doc;
  }

  /**
   * PUT /api/tareas/:id — imports de Google Calendar son read-only (scope calendar.readonly).
   * `repetir` llega solo si el usuario cambió la repetición: una regla, o null para detenerla.
   */
  async update(req, res) {
    try {
      const existing = await Tareas.findById(req.params.id)
        .select('-googleDueHistory -archivos').lean();
      if (!existing) {
        return res.status(404).json({ message: 'Recurso no encontrado' });
      }
      if (this.isGoogleCalendarReadonly(existing)) {
        return res.status(403).json({
          error: 'Los eventos de Google Calendar son de solo lectura',
          code: 'GOOGLE_CALENDAR_READONLY',
        });
      }
      this.keepClientGoogleSyncFields(req.body);
      const { repetir } = req.body;
      delete req.body.repetir;
      const { withRecurrence } = await import('../utils/calendarVirtualUtils.js');
      const { isSameRrule, isUsableRrule, setTaskRecurrence } = await import('../services/googleTasksRecurrenceService.js');
      const after = (key) => (req.body[key] === undefined ? existing[key] : req.body[key]);
      const fecha = after('fechaInicio') || after('fechaVencimiento');
      const [{ recurrencia }] = await withRecurrence(existing.usuario, [existing]);
      // Sin fecha (backlog) no hay turno del que partir: la serie queda como está
      const cambia = repetir !== undefined && fecha && !isSameRrule(repetir, recurrencia, fecha);
      if (cambia && repetir && !isUsableRrule(repetir, fecha)) {
        return res.status(400).json({ error: 'La regla de repetición no es válida' });
      }
      const saved = {
        code: 200,
        status(code) { this.code = code; return this; },
        json(body) { this.body = body; return this; },
      };
      await super.update(req, saved);
      if (saved.code !== 200) return res.status(saved.code).json(saved.body);
      if (!cambia) return res.json(await this.toTaskResponse(saved.body));
      await setTaskRecurrence(req.params.id, repetir, recurrencia);
      return res.json(await this.toTaskResponse(await Tareas.findById(req.params.id)));
    } catch (error) {
      console.error('Error en update tarea:', error);
      return res.status(500).json({ error: error.message });
    }
  }

  /**
   * DELETE /api/tareas/:id — borra en Mongo y, si está linkeada, en Google Tasks.
   * El fallo de Google no revierte el delete local (evita tareas fantasma en Attadia).
   */
  async delete(req, res) {
    try {
      const item = await Tareas.findById(req.params.id);
      if (!item) {
        return res.status(404).json({ message: 'Recurso no encontrado' });
      }

      if (this.isGoogleCalendarReadonly(item)) {
        return res.status(403).json({
          error: 'Los eventos de Google Calendar son de solo lectura',
          code: 'GOOGLE_CALENDAR_READONLY',
        });
      }

      const googleTaskId = item.googleTasksSync?.googleTaskId;
      const taskListId = item.googleTasksSync?.googleTaskListId;
      const userId = item.usuario?._id || item.usuario;

      if (item.serieId) {
        // Antes de borrar: si no, la lista podría volver a crear el turno en medio
        const { recordDeletedOccurrence } = await import('../services/googleTasksRecurrenceService.js');
        await recordDeletedOccurrence(userId, item);
      }
      await Tareas.findByIdAndDelete(req.params.id);

      if (googleTaskId && userId) {
        try {
          const googleTasksService = (await import('../services/googleTasksService.js')).default;
          await googleTasksService.deleteGoogleTask(String(userId), taskListId, googleTaskId);
        } catch (googleErr) {
          console.warn(
            `Tarea ${req.params.id} eliminada localmente; Google Tasks falló:`,
            googleErr?.message || googleErr,
          );
        }
      }

      return res.json({ message: 'Recurso eliminado correctamente' });
    } catch (error) {
      console.error('Error en delete tarea:', error);
      return res.status(500).json({ error: error.message });
    }
  }

  // GET /api/tareas/list — lista Ahora/Luego acotada (sin paginar todo el universo)
  async getList(req, res) {
    try {
      const { from, to, includeCompleted, includeCalendarEvents, includeBacklog, includePlanned } = req.query;
      const { getTareasForListRange, getDefaultListRange } = await import(
        '../utils/tareasAgendaUtils.js',
      );

      let rangeFrom;
      let rangeTo;
      if (from && to) {
        rangeFrom = new Date(from);
        rangeTo = new Date(to);
        if (Number.isNaN(rangeFrom.getTime()) || Number.isNaN(rangeTo.getTime())) {
          return res.status(400).json({ error: 'Fechas from/to no válidas' });
        }
      } else {
        const def = getDefaultListRange();
        rangeFrom = def.from;
        rangeTo = def.to;
      }

      const include =
        includeCompleted === 'true'
        || includeCompleted === true
        || includeCompleted === '1';

      const docs = await getTareasForListRange(
        req.user.id,
        rangeFrom,
        rangeTo,
        {
          includeCompleted: include,
          includeCalendarEvents: includeCalendarEvents === 'true',
          includeBacklog: includeBacklog === 'true',
          includePlanned: includePlanned === 'true',
        },
      );

      res.json({
        docs,
        totalDocs: docs.length,
        range: {
          from: rangeFrom.toISOString(),
          to: rangeTo.toISOString(),
        },
      });
    } catch (error) {
      console.error('Error getList:', error);
      res.status(500).json({ error: error.message });
    }
  }

  // GET /api/tareas/agenda?from=ISO&to=ISO — tareas + instancias de series en el rango visible
  async getAgenda(req, res) {
    try {
      const { from, to, includeCompleted } = req.query;
      if (!from || !to) {
        return res.status(400).json({ error: 'Parámetros from y to son requeridos (ISO)' });
      }

      const rangeFrom = new Date(from);
      const rangeTo = new Date(to);
      if (Number.isNaN(rangeFrom.getTime()) || Number.isNaN(rangeTo.getTime())) {
        return res.status(400).json({ error: 'Fechas from/to no válidas' });
      }

      const include =
        includeCompleted === 'true'
        || includeCompleted === true
        || includeCompleted === '1';

      const { getTareasForAgendaRange } = await import('../utils/tareasAgendaUtils.js');
      const { filterDocsForListView } = await import('../utils/tareasAgendaUtils.js');
      let docs = await getTareasForAgendaRange(
        req.user.id,
        rangeFrom,
        rangeTo,
        { completedInRange: true },
      );
      // La grilla muestra las completadas del rango (tachadas), como Google Calendar.
      // Las canceladas van para la lista del día; la grilla las oculta. Desvinculadas, fuera.
      docs = filterDocsForListView(docs, { includeCompleted: true, includeCancelled: true });
      const { withRecurrence } = await import('../utils/calendarVirtualUtils.js');
      docs = await withRecurrence(req.user.id, docs);

      res.json({ docs, totalDocs: docs.length });
    } catch (error) {
      console.error('Error getAgenda:', error);
      res.status(500).json({ error: error.message });
    }
  }

  // GET /api/tareas/objetivo/:objetivoId
  async getByObjetivo(req, res) {
    try {
      const { objetivoId } = req.params;
      const { 
        page = 1, 
        limit = 10, 
        sort = '-fechaInicio',
        estado
      } = req.query;

      const query = { 
        objetivo: objetivoId,
        $or: [
          { usuario: req.user.id },
          { owners: req.user.id },
        ],
      };

      if (estado) query.estado = estado;

      const options = {
        page: parseInt(page),
        limit: parseInt(limit),
        sort,
        lean: true,
        // El panel ya conoce el objetivo (no populate); se excluyen campos pesados.
        // subtareas se conserva: el form de edición las necesita.
        select: '-googleDueHistory -archivos -googleTasksSync.syncErrors',
      };

      const result = await this.Model.paginate(query, options);
      const { withRecurrence } = await import('../utils/calendarVirtualUtils.js');
      result.docs = await withRecurrence(req.user.id, result.docs);
      res.json(result);
    } catch (error) {
      console.error('Error en getByObjetivo:', error);
      res.status(500).json({ error: error.message });
    }
  }

  // GET /api/tareas/admin/all
  async getAllAdmin(req, res) {
    try {
      const result = await this.Model.paginate(
        {},
        {
          populate: this.options.defaultPopulate,
          sort: { createdAt: 'desc' }
        }
      );
      res.json(result);
    } catch (error) {
      console.error('Error al obtener todas las tareas:', error);
      res.status(500).json({ error: 'Error al obtener todas las tareas' });
    }
  }

  // GET /api/tareas/admin/stats
  async getAdminStats(req, res) {
    try {
      const totalTareas = await this.Model.countDocuments();
      const tareasPorEstado = await this.Model.aggregate([
        {
          $group: {
            _id: '$estado',
            count: { $sum: 1 }
          }
        }
      ]);

      const tareasPorPrioridad = await this.Model.aggregate([
        {
          $group: {
            _id: '$prioridad',
            count: { $sum: 1 }
          }
        }
      ]);

      const tareasPorObjetivo = await this.Model.aggregate([
        {
          $group: {
            _id: '$objetivo',
            count: { $sum: 1 }
          }
        },
        {
          $lookup: {
            from: 'objetivos',
            localField: '_id',
            foreignField: '_id',
            as: 'objetivo'
          }
        },
        {
          $unwind: '$objetivo'
        }
      ]);

      const subtareasStats = await Subtareas.aggregate([
        {
          $group: {
            _id: '$estado',
            count: { $sum: 1 }
          }
        }
      ]);

      res.json({
        totalTareas,
        tareasPorEstado,
        tareasPorPrioridad,
        tareasPorObjetivo,
        subtareasStats
      });
    } catch (error) {
      console.error('Error al obtener estadísticas:', error);
      res.status(500).json({ error: 'Error al obtener estadísticas' });
    }
  }

  // POST /api/tareas
  async create(req, res) {
    try {
      console.log('Creando tarea con datos:', req.body);
      
      if (!req.user?.id) {
        return res.status(401).json({ error: 'Usuario no autenticado' });
      }

      // Validar que el objetivo exista y pertenezca al usuario (solo si se especifica objetivo)
      if (req.body.objetivo) {
        const objetivo = await Objetivos.findOne({
          _id: req.body.objetivo,
          usuario: req.user.id
        });

        if (!objetivo) {
          return res.status(404).json({ error: 'El objetivo no existe o no pertenece al usuario' });
        }
      }

      const tipo = String(req.body.tipo || 'TAREA').toUpperCase();
      const normalizedTipo = tipo === 'EVENTO' ? 'EVENTO' : 'TAREA';

      const { rrule, ...tareaBody } = req.body;
      const dueno = await Users.findById(req.user.id).select('googleTasksConfig.enabled').lean();
      tareaBody.googleTasksSync = resolveNewTaskGoogleSync(tareaBody.googleTasksSync, {
        connected: Boolean(dueno?.googleTasksConfig?.enabled),
        tipo: normalizedTipo,
      });

      if (rrule && tareaBody.objetivo) {
        const { createSerie } = await import('./tareaSeriesController.js');
        const mockRes = {
          statusCode: 201,
          body: null,
          status(c) { this.statusCode = c; return this; },
          json(d) { this.body = d; return d; },
        };
        await createSerie(
          {
            user: req.user,
            body: {
              titulo: tareaBody.titulo,
              descripcion: tareaBody.descripcion,
              objetivo: tareaBody.objetivo,
              rrule,
              dtstart: tareaBody.fechaInicio,
              primeraInstancia: { ...tareaBody, tipo: normalizedTipo },
            },
          },
          mockRes,
        );
        if (mockRes.statusCode === 201 && mockRes.body?.primeraInstancia) {
          const saved = mockRes.body.primeraInstancia;
          return res.status(201).json({
            ...(saved.toObject ? saved.toObject() : saved),
            isGoogleTasksEnabled: saved.googleTasksSync?.enabled || false,
          });
        }
      }

      const tarea = new this.Model({
        ...tareaBody,
        tipo: normalizedTipo,
        usuario: req.user.id,
        owners: (() => {
          const incoming = Array.isArray(tareaBody.owners) ? tareaBody.owners : [];
          const ids = incoming
            .map((o) => String(o?._id ?? o?.id ?? o))
            .filter(Boolean);
          if (!ids.includes(String(req.user.id))) ids.unshift(String(req.user.id));
          return [...new Set(ids)];
        })(),
      });

      await tarea.save();
      await tarea.populate([
        {
          path: 'objetivo',
          select: 'nombre descripcion estado googleTasksSync',
        },
      ]);
      
      res.status(201).json({
        ...tarea.toObject(),
        isGoogleTasksEnabled: tarea.googleTasksSync?.enabled || false,
        googleTasksSyncStatus: tarea.googleTasksSync?.syncStatus || null,
        googleTaskId: tarea.googleTasksSync?.googleTaskId || null
      });
    } catch (error) {
      console.error('Error al crear tarea:', error);
      if (error.name === 'ValidationError') {
        return res.status(400).json({ 
          error: 'Error de validación', 
          details: Object.values(error.errors).map(e => e.message)
        });
      }
      res.status(500).json({ error: error.message });
    }
  }

  // POST /api/tareas/:id/subtareas
  async addSubtarea(req, res) {
    try {
      const { id } = req.params;
      const tarea = await this.Model.findOne({ _id: id, usuario: req.user.id });

      if (!tarea) {
        return res.status(404).json({ error: 'Tarea no encontrada' });
      }

      const subtarea = new Subtareas({
        ...req.body,
        tarea: id,
        usuario: req.user.id,
        orden: (tarea.subtareas?.length || 0) + 1
      });

      await subtarea.save();
      
      tarea.subtareas.push(subtarea._id);
      await tarea.save();

      res.status(201).json(subtarea);
    } catch (error) {
      console.error('Error al añadir subtarea:', error);
      res.status(500).json({ error: 'Error al añadir subtarea' });
    }
  }

  // DELETE /api/tareas/:id/subtareas/:subtareaId
  async removeSubtarea(req, res) {
    try {
      const { id, subtareaId } = req.params;
      const tarea = await this.Model.findOne({ _id: id, usuario: req.user.id });

      if (!tarea) {
        return res.status(404).json({ error: 'Tarea no encontrada' });
      }

      // Eliminar la subtarea
      await Subtareas.findOneAndDelete({ 
        _id: subtareaId,
        tarea: id,
        usuario: req.user.id
      });

      // Eliminar la referencia de la tarea
      tarea.subtareas = tarea.subtareas.filter(
        subtarea => subtarea.toString() !== subtareaId
      );
      await tarea.save();

      res.json({ message: 'Subtarea eliminada correctamente' });
    } catch (error) {
      console.error('Error al eliminar subtarea:', error);
      res.status(500).json({ error: 'Error al eliminar subtarea' });
    }
  }

  // PATCH /api/tareas/:id/subtareas
  async updateSubtareas(req, res) {
    try {
      const { id } = req.params;
      const { subtareaId, completada } = req.body;

      // Verificar que la tarea exista y pertenezca al usuario
      const tarea = await this.Model.findOne({
        _id: id,
        usuario: req.user.id,
      });

      if (!tarea) {
        return res.status(404).json({ error: 'Tarea no encontrada' });
      }

      // Actualizar la subtarea específica
      if (subtareaId) {
        const subtareaIndex = tarea.subtareas.findIndex(
          st => st._id.toString() === subtareaId
        );

        if (subtareaIndex === -1) {
          return res.status(404).json({ error: 'Subtarea no encontrada' });
        }

        // Actualizar el estado de la subtarea
        tarea.subtareas[subtareaIndex].completada = completada;

        // Actualizar el estado de la tarea basado en las subtareas
        const todasCompletadas = tarea.subtareas.every(st => st.completada);
        const algunaCompletada = tarea.subtareas.some(st => st.completada);

        if (todasCompletadas) {
          tarea.estado = 'COMPLETADA';
          tarea.completada = true;
        } else if (algunaCompletada) {
          tarea.estado = 'EN_PROGRESO';
          tarea.completada = false;
        } else {
          tarea.estado = 'PENDIENTE';
          tarea.completada = false;
        }

        // Guardar los cambios
        await tarea.save();

        // Obtener la tarea actualizada con todas sus relaciones
        const tareaActualizada = await this.Model.findById(id).populate([
          {
            path: 'objetivo',
            select: 'nombre descripcion estado',
          },
        ]);

        // Actualizar el objetivo si es necesario
        const Objetivos = mongoose.model('Objetivos');
        const objetivo = await Objetivos.findById(tarea.objetivo);
        if (objetivo) {
          const tareasDelObjetivo = await this.Model.find({ objetivo: objetivo._id });
          const todasTareasCompletadas = tareasDelObjetivo.every(t => t.estado === 'COMPLETADA');
          const algunaTareaEnProgreso = tareasDelObjetivo.some(t => t.estado === 'EN_PROGRESO' || t.estado === 'COMPLETADA');
          
          let nuevoEstadoObjetivo = 'PENDIENTE';
          if (todasTareasCompletadas) {
            nuevoEstadoObjetivo = 'COMPLETADO';
          } else if (algunaTareaEnProgreso) {
            nuevoEstadoObjetivo = 'EN_PROGRESO';
          }
          
          await Objetivos.findByIdAndUpdate(objetivo._id, { estado: nuevoEstadoObjetivo });
        }

        return res.json(tareaActualizada);
      }

      // Si no hay subtareaId, actualizar todas las subtareas
      const { subtareas } = req.body;
      tarea.subtareas = subtareas;
      await tarea.save();

      const tareaActualizada = await this.Model.findById(id).populate([
        {
          path: 'objetivo',
          select: 'nombre descripcion estado',
        },
      ]);

      res.json(tareaActualizada);
    } catch (error) {
      console.error('Error al actualizar subtareas:', error);
      res.status(500).json({ error: 'Error al actualizar subtareas' });
    }
  }

  // PATCH /api/tareas/:id/estado
  async updateEstado(req, res) {
    try {
      const { estado } = req.body;

      if (!['PENDIENTE', 'EN_PROGRESO', 'COMPLETADA', 'CANCELADA'].includes(estado)) {
        return res.status(400).json({ error: 'Estado no válido' });
      }

      const existing = await this.Model.findById(req.params.id)
        .select('tipo googleCalendarSync');
      if (!existing) {
        return res.status(404).json({ error: 'Tarea no encontrada' });
      }
      if (this.isGoogleCalendarReadonly(existing)) {
        return res.status(403).json({
          error: 'Los eventos de Google Calendar son de solo lectura',
          code: 'GOOGLE_CALENDAR_READONLY',
        });
      }

      const update = { estado, completada: estado === 'COMPLETADA' };

      const tarea = await this.Model.findOneAndUpdate(
        {
          _id: req.params.id,
          $or: [{ usuario: req.user.id }, { owners: req.user.id }],
        },
        update,
        { new: true, runValidators: true },
      );

      if (!tarea) {
        return res.status(404).json({ error: 'Tarea no encontrada' });
      }

      if (estado === 'COMPLETADA' && tarea.serieId && !tarea.esExcepcionSerie) {
        try {
          const { default: googleTasksService } = await import('../services/googleTasksService.js');
          const { generateNextSerieInstance } = await import('../services/googleTasksRecurrenceService.js');
          await generateNextSerieInstance(googleTasksService, tarea, req.user.id);
        } catch (serieErr) {
          console.warn('No se pudo generar siguiente ocurrencia de serie:', serieErr.message);
        }
      }

      res.json(await this.toTaskResponse(tarea));
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }

  // Sobrescribimos el método getAll del BaseController
  async getAll(req, res) {
    try {
      const { 
        page = 1, 
        limit = 50, // Aumentamos el límite para mostrar más tareas
        sort = 'fechaInicio', // Ordenar por fecha de inicio por defecto
        estado,
        objetivo,
        tipo,
      } = req.query;

      const query = {
        $or: [
          { usuario: req.user.id },
          { owners: req.user.id },
        ],
      };

      if (estado) {
        const parts = String(estado)
          .split(',')
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean);
        query.estado = parts.length > 1 ? { $in: parts } : parts[0];
      }
      if (objetivo) query.objetivo = objetivo;
      if (tipo && ['TAREA', 'EVENTO'].includes(String(tipo).toUpperCase())) {
        query.tipo = String(tipo).toUpperCase();
      }

      const options = {
        page: parseInt(page),
        limit: parseInt(limit),
        sort,
        populate: [
          {
            path: 'objetivo',
            select: 'nombre estado',
          },
          {
            path: 'owners',
            select: 'nombre email',
          },
        ],
        lean: true,
        leanWithId: true
      };

      const result = await this.Model.paginate(query, options);

      const { docs } = result;

      const transformedDocs = docs.map((doc) => ({
        ...doc,
        id: doc._id != null ? String(doc._id) : doc.id,
        objetivo: doc.objetivo && doc.objetivo._id != null
          ? {
              ...doc.objetivo,
              id: String(doc.objetivo._id),
            }
          : null,
        // Solo incluir información esencial de sincronización
        isGoogleTasksEnabled: doc.googleTasksSync?.enabled || false,
        googleTasksSyncStatus: doc.googleTasksSync?.syncStatus || null
        // Remover googleTaskId para reducir tamaño de respuesta
      }));

      res.json({
        ...result,
        docs: transformedDocs,
      });
    } catch (error) {
      console.error('Error en getAll:', error);
      res.status(500).json({ error: error.message });
    }
  }
}

export const tareasController = new TareasController(); 