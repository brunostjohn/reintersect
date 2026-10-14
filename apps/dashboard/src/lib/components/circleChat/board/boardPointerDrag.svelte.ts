import type { Attachment } from "svelte/attachments";
import type { BoardColumn, BoardGroup, BoardItem } from "./boardColumns";
import type { BoardDrag, DragPoint } from "./boardDrag";
import type { BoardGhost } from "./boardGhost";
import { tick } from "svelte";
import { prefersReducedMotion } from "svelte/motion";
import { boardColumns, findBoardItem } from "./boardColumns";
import { DRAG_START_PX, dragOver, slotLane } from "./boardDrag";
import {
  autoScroll,
  laneUnder,
  localBox,
  pointOf,
  pressedCard,
  restingPoint,
  scrollUnder,
  slotOf,
  startsDrag,
  swallowNextClick,
  toLocal,
  whenRendered,
} from "./boardDragDom";
import { createBoardGhost } from "./boardGhost";

export interface BoardDrop {
  readonly item: BoardItem;
  readonly from: string;
  readonly to: BoardColumn;
}

interface PointerDragOptions {
  readonly groups: () => ReadonlyArray<BoardGroup>;
  readonly enabled: () => boolean;
  readonly ondrop: (drop: BoardDrop) => void;
}

interface Pressed {
  readonly pointerId: number;
  readonly start: DragPoint;
  readonly card: HTMLElement;
  readonly postId: string;
  readonly from: string;
}

interface DragSession {
  root: HTMLElement | null;
  pressed: Pressed | null;
  ghost: BoardGhost | null;
  grab: DragPoint;
  point: DragPoint;
  frame: number;
}

export const useBoardPointerDrag = ({ groups, enabled, ondrop }: PointerDragOptions) => {
  let drag = $state.raw<BoardDrag | null>(null);

  const session: DragSession = {
    root: null,
    pressed: null,
    ghost: null,
    grab: { x: 0, y: 0 },
    point: { x: 0, y: 0 },
    frame: 0,
  };

  const step = () => {
    const { root, ghost, grab, point } = session;

    session.frame = 0;
    if (root === null || drag === null || drag.phase !== "dragging") return;

    const at = toLocal(root, point);

    ghost?.moveTo({ x: at.x - grab.x, y: at.y - grab.y });

    const scrolled = autoScroll({ root, over: drag.over, point });

    drag = dragOver(drag, laneUnder(root, point));
    if (scrolled) session.frame = requestAnimationFrame(step);
  };

  const listen = () => {
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", onKey, true);
  };

  const unlisten = () => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", cancel);
    window.removeEventListener("keydown", onKey, true);
    cancelAnimationFrame(session.frame);
    session.frame = 0;
  };

  const finish = () => {
    session.ghost?.remove();
    session.ghost = null;
    session.pressed = null;
    drag = null;
  };

  const settle = (over: string | null) => {
    const { root, ghost } = session;
    const current = drag;

    if (current === null || root === null || ghost === null) return finish();

    drag = { ...current, over, phase: "settling" };

    void tick().then(() =>
      whenRendered(
        () => slotOf(root, current.postId),
        (slot) => {
          if (slot === null) return finish();

          slot.scrollIntoView({ block: "nearest", inline: "nearest" });
          ghost.settle(toLocal(root, restingPoint(slot)), finish);
        },
      ),
    );
  };

  const begin = (pressed: Pressed) => {
    const { root } = session;

    if (root === null) return;

    const box = localBox(root, pressed.card);
    const grabbed = toLocal(root, pressed.start);

    session.grab = { x: grabbed.x - box.x, y: grabbed.y - box.y };
    session.ghost = createBoardGhost({
      card: pressed.card,
      host: root,
      width: box.width,
      reduced: prefersReducedMotion.current,
    });
    window.getSelection()?.removeAllRanges();
    drag = {
      postId: pressed.postId,
      from: pressed.from,
      over: pressed.from,
      height: box.height,
      phase: "dragging",
    };
    step();
  };

  const drop = () => {
    const current = drag;

    unlisten();
    if (current === null) return finish();

    swallowNextClick();

    const found = findBoardItem(groups(), current.postId);

    if (found === null) return settle(null);

    const columns = boardColumns(groups());
    const lane = slotLane({ drag: current, item: found.item, columns });
    const to = columns.find(({ key }) => key === lane);

    if (to !== undefined && lane !== found.from) ondrop({ item: found.item, from: found.from, to });

    settle(lane);
  };

  const cancel = () => {
    unlisten();
    if (drag === null) return finish();

    settle(null);
  };

  const onMove = (event: PointerEvent) => {
    const { pressed } = session;

    if (pressed === null || event.pointerId !== pressed.pointerId) return;
    if (event.buttons === 0) return drop();

    session.point = pointOf(event);

    if (drag !== null) return schedule();

    const moved = Math.hypot(session.point.x - pressed.start.x, session.point.y - pressed.start.y);

    if (moved >= DRAG_START_PX) begin(pressed);
  };

  const onUp = (event: PointerEvent) => {
    if (session.pressed?.pointerId === event.pointerId) drop();
  };

  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    if (drag !== null) {
      event.preventDefault();
      event.stopPropagation();
    }

    cancel();
  };

  const schedule = () => {
    if (session.frame === 0) session.frame = requestAnimationFrame(step);
  };

  const press = (event: PointerEvent) => {
    if (!enabled() || drag !== null || session.pressed !== null) return;

    const pressed = pressedCard(event.target);

    if (pressed === null || !startsDrag({ event, card: pressed.card })) return;

    session.pressed = { ...pressed, pointerId: event.pointerId, start: pointOf(event) };
    session.point = pointOf(event);
    listen();
  };

  const refuseNative = (event: DragEvent) => {
    if (pressedCard(event.target) !== null) event.preventDefault();
  };

  const surface: Attachment<HTMLElement> = (element) => {
    session.root = element;
    element.addEventListener("pointerdown", press);
    element.addEventListener("dragstart", refuseNative);

    return () => {
      element.removeEventListener("pointerdown", press);
      element.removeEventListener("dragstart", refuseNative);
      unlisten();
      finish();
      session.root = null;
    };
  };

  const wheel = (event: WheelEvent) => {
    if (session.root !== null) scrollUnder(session.root, event);
  };

  return {
    surface,
    wheel,
    get drag() {
      return drag;
    },
  };
};
