/** Registro inyectado por cada app para toolbar y slots de AgendaUnifiedBar. */

let toolbarModules = [];
const agendaBarSlots = {};

/** Suma barras; una con el mismo id reemplaza a la anterior. La app única registra las tres. */
export function registerToolbarModules(modules) {
  const ids = new Set(modules.map((m) => m.id));
  toolbarModules = [...toolbarModules.filter((m) => !ids.has(m.id)), ...modules];
}

export function getToolbarModules() {
  return toolbarModules;
}

export function registerAgendaBarSlots(slots) {
  Object.assign(agendaBarSlots, slots);
}

export function getAgendaBarSlot(name) {
  return agendaBarSlots[name] || null;
}
