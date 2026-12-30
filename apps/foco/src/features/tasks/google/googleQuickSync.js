/** Pide a Google lo que cambió al abrir la app, al volver a ella y mientras se usa. Sin React. */

export const QUICK_SYNC_EVERY_MS = 90 * 1000;
/** Sin tocar la app este rato, se deja de preguntar hasta que se vuelva a usar. */
export const QUICK_SYNC_IDLE_MS = 5 * 60 * 1000;
const MAX_WAIT_MS = 15 * 60 * 1000;
const WAKE_GAP_MS = 20 * 1000;
const USE_EVENTS = ['pointerdown', 'keydown', 'wheel'];

/**
 * @param {() => Promise<{ ok?: boolean, enabled?: boolean, changed?: number }>} request
 * @param {() => void} onChange llegó algo nuevo de Google
 * @returns {() => void} para detenerla
 */
export function startGoogleQuickSync({ request, onChange, doc = document }) {
  let timer = null;
  let running = false;
  let stopped = false;
  let fails = 0;
  let lastUse = Date.now();
  let lastRun = 0;

  const visible = () => doc.visibilityState !== 'hidden';
  const inUse = () => visible() && Date.now() - lastUse < QUICK_SYNC_IDLE_MS;
  // Si falla, cada vez espera el doble
  const wait = () => Math.min(QUICK_SYNC_EVERY_MS * 2 ** fails, MAX_WAIT_MS);

  const schedule = (ms) => {
    clearTimeout(timer);
    timer = stopped || running ? null : setTimeout(run, ms);
  };

  async function run() {
    timer = null;
    if (stopped || running || !inUse()) return;
    running = true;
    lastRun = Date.now();
    try {
      const { ok, enabled, changed } = await request();
      fails = ok === false ? fails + 1 : 0;
      if (enabled === false) stop();
      else if (changed > 0 && !stopped) onChange();
    } catch {
      fails += 1;
    }
    running = false;
    schedule(wait());
  }

  const wake = () => {
    if (!visible()) return;
    lastUse = Date.now();
    if (timer || running) return;
    schedule(Math.max(0, lastRun + (fails ? wait() : WAKE_GAP_MS) - Date.now()));
  };
  const onVisibility = () => {
    // Al volver a la app se pregunta enseguida, no cuando tocaba
    clearTimeout(timer);
    timer = null;
    wake();
  };

  function stop() {
    stopped = true;
    clearTimeout(timer);
    doc.removeEventListener('visibilitychange', onVisibility);
    USE_EVENTS.forEach((name) => doc.removeEventListener(name, wake, true));
  }

  doc.addEventListener('visibilitychange', onVisibility);
  USE_EVENTS.forEach((name) => doc.addEventListener(name, wake, { capture: true, passive: true }));
  wake();
  return stop;
}
