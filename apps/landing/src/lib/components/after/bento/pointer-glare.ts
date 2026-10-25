interface Glare {
  x: number;
  y: number;
  glow: number;
}

interface Card {
  card: HTMLElement;
  visible: boolean;
  now: Glare;
}

const TRAIL_MS = 120;

const FADE_MS = 280;

const MAX_FRAME_MS = 34;

const HIDDEN = 0.01;

const SETTLED = 0.0005;

const REST: Glare = { x: 0, y: 0, glow: 0 };

const cards = new Map<Element, Card>();

const pointer = { x: 0, y: 0, active: false, running: false, frame: 0, last: 0 };

const shared: { observer?: IntersectionObserver } = {};

const approach = (from: number, to: number, ease: number) => from + (to - from) * ease;

const aim = (box: DOMRect, now: Glare) => {
  const over =
    pointer.active &&
    pointer.x >= box.left &&
    pointer.x <= box.right &&
    pointer.y >= box.top &&
    pointer.y <= box.bottom;

  if (!over) return { ...now, glow: 0 };

  return {
    x: pointer.x - (box.left + box.width / 2),
    y: pointer.y - (box.top + box.height / 2),
    glow: 1,
  };
};

const unsettled = (now: Glare, goal: Glare) =>
  Math.abs(goal.glow - now.glow) > SETTLED ||
  Math.abs(goal.x - now.x) > 0.05 ||
  Math.abs(goal.y - now.y) > 0.05;

const write = ({ card, now }: Card) => {
  card.style.setProperty("--bento-gx", `${now.x.toFixed(1)}px`);
  card.style.setProperty("--bento-gy", `${now.y.toFixed(1)}px`);
  card.style.setProperty("--bento-glow", now.glow.toFixed(3));
};

const step = (time: number) => {
  pointer.frame = 0;
  const elapsed = Math.min(Math.max(time - pointer.last, 0), MAX_FRAME_MS);
  pointer.last = time;
  const trail = 1 - Math.exp(-elapsed / TRAIL_MS);
  const fade = 1 - Math.exp(-elapsed / FADE_MS);
  const visible = [...cards.values()].filter((entry) => entry.visible);
  const goals = visible.map((entry) => aim(entry.card.getBoundingClientRect(), entry.now));

  const moving = visible
    .map((entry, index) => {
      const goal = goals[index] ?? REST;
      if (!unsettled(entry.now, goal)) return false;

      const follow = entry.now.glow < HIDDEN ? 1 : trail;
      entry.now = {
        x: approach(entry.now.x, goal.x, follow),
        y: approach(entry.now.y, goal.y, follow),
        glow: approach(entry.now.glow, goal.glow, fade),
      };
      write(entry);
      return unsettled(entry.now, goal);
    })
    .some(Boolean);

  pointer.running = moving;
  if (moving) schedule();
};

const schedule = () => {
  if (pointer.frame) return;

  if (!pointer.running) pointer.last = performance.now();
  pointer.running = true;
  pointer.frame = requestAnimationFrame(step);
};

const move = (event: PointerEvent) => {
  if (event.pointerType === "touch") return;

  pointer.x = event.clientX;
  pointer.y = event.clientY;
  pointer.active = true;
  schedule();
};

const leave = (event: MouseEvent) => {
  if (event.relatedTarget) return;

  pointer.active = false;
  schedule();
};

const scroll = () => {
  if (pointer.active) schedule();
};

const reveal = (entries: IntersectionObserverEntry[]) => {
  entries.forEach((entry) => {
    const card = cards.get(entry.target);
    if (card) card.visible = entry.isIntersecting;
  });
  schedule();
};

const listen = () => {
  shared.observer = new IntersectionObserver(reveal, { rootMargin: "120px" });
  window.addEventListener("pointermove", move, { passive: true });
  window.addEventListener("scroll", scroll, { passive: true });
  document.addEventListener("mouseout", leave);
};

const unlisten = () => {
  shared.observer?.disconnect();
  shared.observer = undefined;
  cancelAnimationFrame(pointer.frame);
  pointer.frame = 0;
  pointer.running = false;
  window.removeEventListener("pointermove", move);
  window.removeEventListener("scroll", scroll);
  document.removeEventListener("mouseout", leave);
};

export const trackGlare = (card: HTMLElement) => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return () => undefined;

  if (cards.size === 0) listen();
  cards.set(card, { card, visible: false, now: REST });
  shared.observer?.observe(card);

  return () => {
    shared.observer?.unobserve(card);
    cards.delete(card);
    if (cards.size === 0) unlisten();
  };
};
