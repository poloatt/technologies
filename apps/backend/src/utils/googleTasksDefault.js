/**
 * Una tarea nueva se sincroniza con Google salvo que se apague a mano. Sin Google conectado, o si es
 * un evento, queda apagada: encendida mostraría una sincronización que no existe.
 */
export function resolveNewTaskGoogleSync(sync, { connected, tipo }) {
  if (!connected || tipo === 'EVENTO' || sync?.enabled === false) {
    return { ...sync, enabled: false, needsSync: false };
  }
  return { ...sync, enabled: true, needsSync: true, syncStatus: 'pending' };
}
