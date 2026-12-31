import clienteAxios from '@shared/config/axios'

/** Rutas de Foco con deshacer: entidad y llamadas a la API. */
export const focoRoutesMap = {
  '/objetivos': {
    entity: 'objetivo',
    apiService: {
      create: (data) => clienteAxios.post('/api/objetivos', data).then(res => res.data),
      update: (id, data) => clienteAxios.put(`/api/objetivos/${id}`, data).then(res => res.data),
      delete: (id) => clienteAxios.delete(`/api/objetivos/${id}`).then(res => res.data),
      getById: (id) => clienteAxios.get(`/api/objetivos/${id}`).then(res => res.data)
    }
  },
  '/tareas': {
    entity: 'tarea',
    apiService: {
      create: (data) => clienteAxios.post('/api/tareas', data).then(res => res.data),
      update: (id, data) => clienteAxios.put(`/api/tareas/${id}`, data).then(res => res.data),
      delete: (id) => clienteAxios.delete(`/api/tareas/${id}`).then(res => res.data),
      getById: (id) => clienteAxios.get(`/api/tareas/${id}`).then(res => res.data)
    }
  },
  '/archivo': {
    entity: 'tarea',
    apiService: {
      create: (data) => clienteAxios.post('/api/tareas', data).then(res => res.data),
      update: (id, data) => clienteAxios.put(`/api/tareas/${id}`, data).then(res => res.data),
      delete: (id) => clienteAxios.delete(`/api/tareas/${id}`).then(res => res.data),
      getById: (id) => clienteAxios.get(`/api/tareas/${id}`).then(res => res.data)
    }
  },
  '/rutinas': {
    entity: 'rutina',
    apiService: {
      create: (data) => clienteAxios.post('/api/rutinas', data).then(res => res.data),
      update: (id, data) => clienteAxios.put(`/api/rutinas/${id}`, data).then(res => res.data),
      delete: (id) => clienteAxios.delete(`/api/rutinas/${id}`).then(res => res.data),
      getById: (id) => clienteAxios.get(`/api/rutinas/${id}`).then(res => res.data)
    }
  }
}
