import type { DragPoint, LaneBox } from "./boardDrag";
import { edgeStep, nearestLane } from "./boardDrag";

// i18n-ignore: a CSS selector for controls that keep their own pointer behaviour
const NO_DRAG = "button, input, textarea, select, [contenteditable], [role='button']";

const RENDER_WAIT_FRAMES = 6;

interface AutoScrollOptions {
  readonly root: HTMLElement;
  readonly over: string | null;
  readonly point: DragPoint;
}

interface PressOptions {
  readonly event: PointerEvent;
  readonly card: HTMLElement;
}

const lanesOf = (root: HTMLElement) => root.querySelector("[data-board-lanes]");

const laneBoxes = (root: HTMLElement) =>
  Array.from(root.querySelectorAll<HTMLElement>("[data-board-lane]"), (lane): LaneBox => {
    const { left, right } = lane.getBoundingClientRect();

    return { key: lane.dataset.boardLane ?? "", left, right };
  });

const scrollAlong = (element: Element | null, axis: "x" | "y", step: number) => {
  if (element === null || step === 0) return false;

  const before = axis === "x" ? element.scrollLeft : element.scrollTop;

  if (axis === "x") element.scrollLeft += step;
  else element.scrollTop += step;

  return (axis === "x" ? element.scrollLeft : element.scrollTop) !== before;
};

export const pointOf = ({ clientX, clientY }: MouseEvent): DragPoint => ({
  x: clientX,
  y: clientY,
});

export const toLocal = (root: HTMLElement, point: DragPoint) => {
  const rect = root.getBoundingClientRect();
  const scale = root.offsetWidth > 0 ? rect.width / root.offsetWidth : 1;

  return { x: (point.x - rect.left) / scale, y: (point.y - rect.top) / scale };
};

export const localBox = (root: HTMLElement, element: HTMLElement) => {
  const { left, top, right, bottom } = element.getBoundingClientRect();
  const start = toLocal(root, { x: left, y: top });
  const end = toLocal(root, { x: right, y: bottom });

  return { ...start, width: end.x - start.x, height: end.y - start.y };
};

export const laneUnder = (root: HTMLElement, point: DragPoint) => {
  const lanes = lanesOf(root);

  if (lanes === null) return null;

  return nearestLane({ lanes: laneBoxes(root), bounds: lanes.getBoundingClientRect(), point });
};

export const autoScroll = ({ root, over, point }: AutoScrollOptions) => {
  const lanes = lanesOf(root);
  const list =
    over === null
      ? null
      : root.querySelector(`[data-board-lane="${CSS.escape(over)}"] [data-board-lane-list]`);
  const across = lanes?.getBoundingClientRect();
  const down = list?.getBoundingClientRect();
  const scrolledAcross =
    across !== undefined &&
    point.y >= across.top &&
    point.y <= across.bottom &&
    scrollAlong(lanes, "x", edgeStep(across.left, across.right, point.x));
  const scrolledDown =
    down !== undefined &&
    point.x >= down.left &&
    point.x <= down.right &&
    scrollAlong(list, "y", edgeStep(down.top, down.bottom, point.y));

  return scrolledAcross || scrolledDown;
};

export const restingPoint = (slot: Element): DragPoint => {
  const row = slot.closest("li");
  const list = row?.parentElement ?? null;

  if (!(row instanceof HTMLElement) || list === null || row.offsetParent !== list) {
    const { left, top } = slot.getBoundingClientRect();

    return { x: left, y: top };
  }

  const { left, top } = list.getBoundingClientRect();

  return { x: left + row.offsetLeft, y: top + row.offsetTop };
};

export const scrollUnder = (root: HTMLElement, event: WheelEvent) => {
  const lane = laneUnder(root, pointOf(event));
  const list =
    lane === null
      ? null
      : root.querySelector(`[data-board-lane="${CSS.escape(lane)}"] [data-board-lane-list]`);

  list?.scrollBy({ top: event.deltaY });
  lanesOf(root)?.scrollBy({ left: event.deltaX });
};

export const slotOf = (root: HTMLElement, postId: string) =>
  root.querySelector(`[data-board-slot="${CSS.escape(postId)}"]`);

export const cardIn = (lane: string, postId: string) =>
  document.querySelector<HTMLElement>(
    `[data-board-lane="${CSS.escape(lane)}"] [data-post-id="${CSS.escape(postId)}"]`,
  );

export const pressedCard = (target: EventTarget | null) => {
  const card = target instanceof Element ? target.closest<HTMLElement>("[data-board-card]") : null;
  const postId = card?.dataset.boardCard;
  const from = card?.closest<HTMLElement>("[data-board-lane]")?.dataset.boardLane;

  if (!(card && postId) || from === undefined) return null;

  return { card, postId, from };
};

export const whenRendered = <T extends Element>(
  find: () => T | null,
  done: (found: T | null) => void,
) => {
  const look = (framesLeft: number) => {
    const found = find();

    if (found === null && framesLeft > 0) {
      requestAnimationFrame(() => look(framesLeft - 1));
    } else {
      done(found);
    }
  };

  look(RENDER_WAIT_FRAMES);
};

export const startsDrag = ({ event, card }: PressOptions) => {
  const blocker = event.target instanceof Element ? event.target.closest(NO_DRAG) : null;

  if (event.button !== 0 || event.pointerType === "touch") return false;

  return blocker === null || !card.contains(blocker);
};

export const swallowNextClick = () => {
  const swallow = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };

  window.addEventListener("click", swallow, { capture: true, once: true });
  setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
};
