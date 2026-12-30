import { useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';

const SWIPE_PX = 72;
const MAX_PULL_PX = 56;
const ENTER_PX = 72;
const WHEEL_PX = 260;
const WHEEL_GAP_MS = 220;
const WHEEL_COOLDOWN_MS = 700;
/** Pausa que hace falta tras desplazar una lista para que la rueda vuelva a pasar de día. */
const WHEEL_SCROLL_REST_MS = 800;

/** Lo que falta por desplazar, entre `target` y `root`, hacia arriba y hacia abajo. */
function scrollRoom(target, root) {
  let up = 0;
  let down = 0;
  for (let node = target; node && node !== root.parentElement; node = node.parentElement) {
    const slack = node.scrollHeight - node.clientHeight;
    if (slack > 1 && /auto|scroll/.test(getComputedStyle(node).overflowY)) {
      up = Math.max(up, node.scrollTop);
      down = Math.max(down, slack - node.scrollTop);
    }
  }
  return { up: up > 1, down: down > 1 };
}

/**
 * Pasar de día deslizando en vertical, con el mismo sentido que el feed de rutinas: seguir
 * bajando retrocede un día (-1), seguir subiendo avanza (+1). Una lista con contenido se
 * desplaza primero; solo un gesto que empieza en su borde cambia de día.
 * Se mueve solo lo marcado con `data-day-content`: el encabezado y el fondo quedan fijos.
 */
export default function useDaySwipe(onStep) {
  const ref = useRef(null);
  const onStepRef = useRef(onStep);
  useEffect(() => { onStepRef.current = onStep; }, [onStep]);

  useEffect(() => {
    const root = ref.current;
    if (!root) return undefined;

    // Mover una tarea a otra sección no cambia de día
    const isDraggingTask = () => Boolean(root.querySelector('[data-task-dragging]'));

    // El feed tiene su propio desplazamiento entre días
    const isOwnArea = (target) => !target.closest?.('[data-rutina-feed]') && !isDraggingTask();

    const getContent = () => root.querySelector('[data-day-content]');

    let touch = null;
    const pull = (px) => {
      const content = getContent();
      if (!content) return;
      content.style.transition = px ? 'none' : 'transform 180ms ease';
      content.style.transform = px ? `translateY(${px}px)` : '';
    };

    // El día nuevo entra por el lado hacia el que se desliza. Extendido, ya lo hace el feed.
    const changeDay = (step) => {
      // El día nuevo tiene que estar dibujado antes de animar: si no, entra el contenido del
      // anterior y se reemplaza a mitad de camino.
      flushSync(() => onStepRef.current(step));
      if (root.querySelector('[data-rutina-feed]')) return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      getContent()?.animate(
        [{ transform: `translateY(${-step * ENTER_PX}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
        { duration: 240, easing: 'ease-out' },
      );
    };

    const onTouchStart = (event) => {
      if (event.touches.length !== 1 || !isOwnArea(event.target)) {
        if (touch) pull(0);
        touch = null;
        return;
      }
      const { clientX, clientY } = event.touches[0];
      touch = { x: clientX, y: clientY, dy: 0, room: scrollRoom(event.target, root), active: null };
    };
    const onTouchMove = (event) => {
      if (!touch) return;
      const dx = event.touches[0].clientX - touch.x;
      const dy = event.touches[0].clientY - touch.y;
      if (touch.active === null && Math.hypot(dx, dy) > 10) {
        if (isDraggingTask()) {
          touch = null;
          return;
        }
        const vertical = Math.abs(dy) > Math.abs(dx) * 1.5;
        touch.active = vertical && !(dy < 0 ? touch.room.down : touch.room.up);
        touch.sign = Math.sign(dy);
      }
      if (!touch.active) return;
      touch.dy = Math.sign(dy) === touch.sign ? dy : 0;
      pull(Math.sign(touch.dy) * Math.min(MAX_PULL_PX, Math.abs(touch.dy) * 0.4));
    };
    const onTouchEnd = () => {
      if (!touch) return;
      const { active, dy } = touch;
      touch = null;
      if (!active) return;
      pull(0);
      if (Math.abs(dy) >= SWIPE_PX) changeDay(dy < 0 ? -1 : 1);
    };
    const onTouchCancel = () => {
      if (touch?.active) pull(0);
      touch = null;
    };

    let wheel = null;
    let lastWheelAt = 0;
    let coolUntil = 0;
    let scrolledAt = -Infinity;
    let wheelFrame = 0;
    const onWheel = (event) => {
      const now = event.timeStamp;
      const isNew = now - lastWheelAt > WHEEL_GAP_MS;
      lastWheelAt = now;
      if (event.ctrlKey || now < coolUntil || !isOwnArea(event.target)) {
        wheel = null;
        return;
      }
      // Con la rueda se llega al final de una lista de a golpes: seguir girando no es otro gesto
      if (now - scrolledAt < WHEEL_SCROLL_REST_MS) {
        scrolledAt = now;
        wheel = null;
        return;
      }
      if (isNew) wheel = { sum: 0, room: scrollRoom(event.target, root) };
      if (!wheel || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      if (event.deltaY > 0 ? wheel.room.down : wheel.room.up) {
        scrolledAt = now;
        return;
      }
      wheel.sum += event.deltaY;
      if (Math.abs(wheel.sum) < WHEEL_PX) return;
      const step = wheel.sum > 0 ? -1 : 1;
      wheel = null;
      coolUntil = now + WHEEL_COOLDOWN_MS;
      // En el próximo cuadro ya se sabe si este mismo giro desplazó una lista (ver onScroll)
      wheelFrame = requestAnimationFrame(() => {
        if (scrolledAt < now) changeDay(step);
      });
    };
    // El navegador puede desplazar la lista antes de avisar del giro: al medirla ya está en el
    // borde. El evento de desplazamiento es lo que confirma que el giro era para la lista.
    const onScroll = ({ target }) => {
      const now = performance.now();
      if (now - lastWheelAt > WHEEL_GAP_MS || target.scrollHeight - target.clientHeight <= 1) return;
      scrolledAt = now;
      wheel = null;
    };

    // Sin esto, deslizar hacia abajo recarga la página en Android
    const page = document.documentElement;
    const previousOverscroll = page.style.overscrollBehaviorY;
    page.style.overscrollBehaviorY = 'contain';

    const passive = { passive: true };
    root.addEventListener('touchstart', onTouchStart, passive);
    root.addEventListener('touchmove', onTouchMove, passive);
    root.addEventListener('touchend', onTouchEnd, passive);
    root.addEventListener('touchcancel', onTouchCancel, passive);
    root.addEventListener('wheel', onWheel, passive);
    root.addEventListener('scroll', onScroll, { passive: true, capture: true });
    return () => {
      page.style.overscrollBehaviorY = previousOverscroll;
      root.removeEventListener('touchstart', onTouchStart);
      root.removeEventListener('touchmove', onTouchMove);
      root.removeEventListener('touchend', onTouchEnd);
      root.removeEventListener('touchcancel', onTouchCancel);
      root.removeEventListener('wheel', onWheel);
      root.removeEventListener('scroll', onScroll, { capture: true });
      cancelAnimationFrame(wheelFrame);
    };
  }, []);

  return ref;
}
