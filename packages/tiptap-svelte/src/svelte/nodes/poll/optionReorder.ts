import { tick } from "svelte";
import { clampOffset, reorderTarget, siblingShift, slotOffset } from "./reorderMath";

const MOTION_MS = 180;
const EASE_IN_OUT = "cubic-bezier(0.65, 0, 0.35, 1)";
const EASE_OUT = "cubic-bezier(0.33, 1, 0.68, 1)";
const DRAG_THRESHOLD_PX = 4;
const LIFT_SCALE = 1.01;
const ROW_SELECTOR = "[data-poll-row]";
const LIFT_SHADOW =
  "0 0 0 1px color-mix(in srgb, currentColor 14%, transparent), 0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)";

export interface OptionDragOptions {
  readonly list: () => HTMLElement | undefined;
  readonly onMove: (from: number, to: number) => void;
}

export interface AnimatedReorderOptions {
  readonly list: HTMLElement | undefined;
  readonly reorder: () => void;
}

interface LiftOptions {
  readonly row: HTMLElement;
  readonly rows: readonly HTMLElement[];
  readonly surface: Element;
  readonly reduce: boolean;
}

interface SettleOptions {
  readonly row: HTMLElement;
  readonly offset: number;
  readonly reduce: boolean;
}

const transitionOf = (reduce: boolean, ...properties: readonly string[]) =>
  reduce
    ? "none"
    : properties.map((property) => [property, `${MOTION_MS}ms`, EASE_OUT].join(" ")).join(", ");

const reducedMotion = () =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const rowsIn = (list: HTMLElement) => Array.from(list.querySelectorAll<HTMLElement>(ROW_SELECTOR));

const transitionEnd = (row: HTMLElement) =>
  new Promise<void>((resolve) => {
    const finish = () => {
      clearTimeout(fallback);
      row.removeEventListener("transitionend", finish);
      resolve();
    };
    const fallback = setTimeout(finish, MOTION_MS + 60);
    row.addEventListener("transitionend", finish);
  });

const liftRow = ({ row, rows, surface, reduce }: LiftOptions) => {
  const tint = getComputedStyle(row).backgroundColor;
  row.dataset.dragging = "";
  row.style.zIndex = "1";
  row.style.background = `linear-gradient(${tint}, ${tint}), ${getComputedStyle(surface).backgroundColor}`;
  row.style.boxShadow = LIFT_SHADOW;
  row.style.transition = transitionOf(reduce, "box-shadow");
  for (const sibling of rows) {
    if (sibling !== row) sibling.style.transition = transitionOf(reduce, "transform");
  }
};

const settleRow = async ({ row, offset, reduce }: SettleOptions) => {
  row.style.transition = transitionOf(reduce, "transform", "box-shadow");
  row.style.boxShadow = "";
  row.style.transform = offset === 0 ? "" : `translateY(${offset}px)`;
  if (!reduce) await transitionEnd(row);
};

const resetRows = (rows: readonly HTMLElement[]) => {
  for (const row of rows) {
    row.style.transition = "";
    row.style.transform = "";
    row.style.zIndex = "";
    row.style.background = "";
    row.style.boxShadow = "";
    delete row.dataset.dragging;
  }
};

export const createOptionDrag =
  ({ list, onMove }: OptionDragOptions) =>
  (press: PointerEvent, index: number) => {
    const container = list();
    const grip = press.currentTarget;
    if (press.button !== 0 || !container || !(grip instanceof HTMLElement)) return;

    press.preventDefault();
    const rows = rowsIn(container);
    const dragged = rows[index];
    if (!dragged) return;

    const bounds = rows.map((row) => row.getBoundingClientRect());
    const reduce = reducedMotion();
    const startY = press.clientY;
    const session = { offset: 0, target: index, dragging: false };
    grip.setPointerCapture(press.pointerId);

    const place = () => {
      dragged.style.transform = `translateY(${session.offset}px)${reduce ? "" : ` scale(${LIFT_SCALE})`}`;
      rows.forEach((row, sibling) => {
        if (sibling === index) return;
        const shift = siblingShift({ rows: bounds, index, target: session.target, sibling });
        row.style.transform = shift === 0 ? "" : `translateY(${shift}px)`;
      });
    };

    const move = (event: PointerEvent) => {
      const offset = event.clientY - startY;
      if (!session.dragging) {
        if (Math.abs(offset) < DRAG_THRESHOLD_PX) return;
        session.dragging = true;
        liftRow({
          row: dragged,
          rows,
          surface: container.closest('[data-type="poll"]') ?? container,
          reduce,
        });
      }
      session.offset = clampOffset({ rows: bounds, index, offset });
      session.target = reorderTarget({ rows: bounds, index, offset: session.offset });
      place();
    };

    const drop = async () => {
      release();
      if (!session.dragging) return;
      const { target } = session;
      const focused = document.activeElement;
      await settleRow({
        row: dragged,
        offset: slotOffset({ rows: bounds, index, target }),
        reduce,
      });
      if (target !== index) {
        onMove(index, target);
        await tick();
      }
      resetRows(rows);
      if (focused instanceof HTMLElement && container.contains(focused)) {
        focused.focus({ preventScroll: true });
      }
    };

    const cancel = async () => {
      release();
      if (!session.dragging) return;
      session.target = index;
      for (const row of rows) if (row !== dragged) row.style.transform = "";
      await settleRow({ row: dragged, offset: 0, reduce });
      resetRows(rows);
    };

    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !session.dragging) return;
      event.preventDefault();
      event.stopPropagation();
      void cancel();
    };
    const blockNativeDrag = (event: DragEvent) => event.preventDefault();
    const up = () => void drop();
    const lost = () => void cancel();

    const release = () => {
      grip.removeEventListener("pointermove", move);
      grip.removeEventListener("pointerup", up);
      grip.removeEventListener("pointercancel", lost);
      grip.removeEventListener("lostpointercapture", lost);
      window.removeEventListener("keydown", escape, true);
      window.removeEventListener("dragstart", blockNativeDrag, true);
      if (grip.hasPointerCapture(press.pointerId)) grip.releasePointerCapture(press.pointerId);
    };

    grip.addEventListener("pointermove", move);
    grip.addEventListener("pointerup", up);
    grip.addEventListener("pointercancel", lost);
    grip.addEventListener("lostpointercapture", lost);
    window.addEventListener("keydown", escape, true);
    window.addEventListener("dragstart", blockNativeDrag, true);
  };

export const animateReorder = async ({ list, reorder }: AnimatedReorderOptions) => {
  const before = new Map(
    (list ? rowsIn(list) : []).map((row) => [row.dataset.pollRow, row.getBoundingClientRect().top]),
  );
  reorder();
  await tick();
  if (!list || reducedMotion()) return;

  for (const row of rowsIn(list)) {
    const previous = before.get(row.dataset.pollRow);
    const delta = previous === undefined ? 0 : previous - row.getBoundingClientRect().top;
    if (Math.abs(delta) < 0.5 || typeof row.animate !== "function") continue;
    row.animate([{ transform: `translateY(${delta}px)` }, { transform: "none" }], {
      duration: MOTION_MS,
      easing: EASE_IN_OUT,
    });
  }
};
