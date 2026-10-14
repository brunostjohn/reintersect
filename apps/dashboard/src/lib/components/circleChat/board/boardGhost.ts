import type { DragPoint } from "./boardDrag";

const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";

const LIFT_MS = 150;

const SETTLE_MS = 200;

const LIFTED = "scale(1.02)";

const GHOST_CLASS = "pointer-events-none absolute left-0 top-0 z-30 will-change-transform";

const LIFT_CLASS = "relative rounded-lg bg-card";

const SHADOW_CLASS = "absolute inset-0 rounded-lg shadow-lg shadow-black/10 dark:shadow-black/50";

const STRIPPED_ATTRIBUTES = ["id", "data-post-id", "data-board-card", "aria-labelledby"];

interface GhostOptions {
  readonly card: HTMLElement;
  readonly host: HTMLElement;
  readonly width: number;
  readonly reduced: boolean;
}

const translate = ({ x, y }: DragPoint) => `translate3d(${x}px, ${y}px, 0)`;

const inertCopy = (card: HTMLElement) => {
  const copy = card.cloneNode(true);

  if (!(copy instanceof HTMLElement)) return null;

  for (const element of [copy, ...copy.querySelectorAll("*")]) {
    for (const name of STRIPPED_ATTRIBUTES) element.removeAttribute(name);
  }

  return copy;
};

export const createBoardGhost = ({ card, host, width, reduced }: GhostOptions) => {
  const ghost = document.createElement("div");
  const lift = document.createElement("div");
  const shadow = document.createElement("div");
  const copy = inertCopy(card);
  const position = { current: { x: 0, y: 0 } };

  ghost.className = GHOST_CLASS;
  ghost.style.width = `${width}px`;
  ghost.inert = true;
  ghost.setAttribute("aria-hidden", "true");
  ghost.dataset.boardGhost = "";
  lift.className = LIFT_CLASS;
  shadow.className = SHADOW_CLASS;
  lift.append(shadow);
  if (copy !== null) lift.append(copy);
  ghost.append(lift);
  host.append(ghost);

  if (!reduced) {
    const lifting = { duration: LIFT_MS, easing: EASE_OUT, fill: "forwards" } as const;

    lift.animate([{ transform: "none" }, { transform: LIFTED }], lifting);
    shadow.animate([{ opacity: 0 }, { opacity: 1 }], lifting);
  }

  const moveTo = (point: DragPoint) => {
    position.current = point;
    ghost.style.transform = translate(point);
  };

  const settle = (to: DragPoint, done: () => void) => {
    const landing = {
      duration: reduced ? 0 : SETTLE_MS,
      easing: EASE_OUT,
      fill: "forwards",
    } as const;
    const flight = ghost.animate(
      [{ transform: translate(position.current) }, { transform: translate(to) }],
      landing,
    );

    lift.animate([{ transform: reduced ? "none" : LIFTED }, { transform: "none" }], landing);
    shadow.animate([{ opacity: 1 }, { opacity: 0 }], landing);
    flight.onfinish = done;
    flight.oncancel = done;
  };

  return { moveTo, settle, remove: () => ghost.remove() };
};

export type BoardGhost = ReturnType<typeof createBoardGhost>;
