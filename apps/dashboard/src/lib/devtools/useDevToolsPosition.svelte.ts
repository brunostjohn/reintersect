import { PersistedState } from "runed";

const VIEWPORT_MARGIN = 16;
const DRAG_THRESHOLD = 4;
const FALLBACK_TRIGGER_SIZE = 56;

export interface DevToolsTriggerPosition {
  x: number;
  y: number;
}

export interface UseDevToolsPosition {
  readonly current: DevToolsTriggerPosition | null;
  readonly dragging: boolean;
  readonly style: string;
  attach: (node: HTMLButtonElement) => { destroy: () => void };
  handlePointerDown: (event: PointerEvent) => void;
  handlePointerMove: (event: PointerEvent) => void;
  handlePointerUp: (event: PointerEvent) => void;
  handleClick: (open: () => void) => void;
  handleContextMenu: (event: MouseEvent, close: () => void) => void;
  set: (position: DevToolsTriggerPosition) => void;
  reset: () => void;
}

export const useDevToolsPosition = (): UseDevToolsPosition => {
  const position = new PersistedState<DevToolsTriggerPosition | null>(
    "reintersect::devtools::triggerPosition",
    null,
  );
  const currentPosition = $derived(position.current);
  const triggerStyle = $derived(
    currentPosition
      ? `left: ${currentPosition.x}px; top: ${currentPosition.y}px;`
      : `right: ${VIEWPORT_MARGIN}px; bottom: ${VIEWPORT_MARGIN}px;`,
  );

  let triggerRef = $state<HTMLButtonElement | null>(null);
  let dragging = $state(false);
  let moved = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragOriginX = 0;
  let dragOriginY = 0;
  let dragPosition: DevToolsTriggerPosition | null = null;

  const getTriggerSize = () => {
    const rect = triggerRef?.getBoundingClientRect();

    return {
      width: rect?.width ?? FALLBACK_TRIGGER_SIZE,
      height: rect?.height ?? FALLBACK_TRIGGER_SIZE,
    };
  };

  const clampPosition = ({ x, y }: DevToolsTriggerPosition): DevToolsTriggerPosition => {
    if (typeof window === "undefined") {
      return { x, y };
    }

    const { width, height } = getTriggerSize();
    const maxX = Math.max(VIEWPORT_MARGIN, window.innerWidth - width - VIEWPORT_MARGIN);
    const maxY = Math.max(VIEWPORT_MARGIN, window.innerHeight - height - VIEWPORT_MARGIN);

    return {
      x: Math.min(Math.max(x, VIEWPORT_MARGIN), maxX),
      y: Math.min(Math.max(y, VIEWPORT_MARGIN), maxY),
    };
  };

  const getDefaultPosition = () => {
    const { width, height } = getTriggerSize();

    return clampPosition({
      x: window.innerWidth - width - VIEWPORT_MARGIN,
      y: window.innerHeight - height - VIEWPORT_MARGIN,
    });
  };

  const syncPositionToViewport = () => {
    if (typeof window === "undefined" || !triggerRef) {
      return;
    }

    const nextPosition = position.current ? clampPosition(position.current) : getDefaultPosition();
    if (
      !position.current ||
      nextPosition.x !== position.current.x ||
      nextPosition.y !== position.current.y
    ) {
      position.current = nextPosition;
    }
  };

  const attach = (node: HTMLButtonElement) => {
    triggerRef = node;
    syncPositionToViewport();
    window.addEventListener("resize", syncPositionToViewport);

    return {
      destroy: () => {
        window.removeEventListener("resize", syncPositionToViewport);

        if (triggerRef === node) {
          triggerRef = null;
        }
      },
    };
  };

  const handlePointerDown = (event: PointerEvent) => {
    if (!triggerRef || event.button !== 0) {
      return;
    }

    const rect = triggerRef.getBoundingClientRect();
    dragging = true;
    moved = false;
    dragStartX = event.clientX;
    dragStartY = event.clientY;
    dragOriginX = rect.left;
    dragOriginY = rect.top;
    dragPosition = { x: rect.left, y: rect.top };

    triggerRef.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: PointerEvent) => {
    if (!(dragging && triggerRef)) {
      return;
    }

    const distanceX = event.clientX - dragStartX;
    const distanceY = event.clientY - dragStartY;

    if (!moved && Math.hypot(distanceX, distanceY) <= DRAG_THRESHOLD) {
      return;
    }

    moved = true;
    dragPosition = clampPosition({
      x: dragOriginX + distanceX,
      y: dragOriginY + distanceY,
    });
    position.current = dragPosition;
  };

  const handlePointerUp = (event: PointerEvent) => {
    if (!(dragging && triggerRef)) {
      return;
    }

    if (triggerRef.hasPointerCapture(event.pointerId)) {
      triggerRef.releasePointerCapture(event.pointerId);
    }

    if (moved && dragPosition) {
      position.current = dragPosition;
    }

    dragging = false;
    dragPosition = null;
  };

  const handleClick = (open: () => void) => {
    if (moved) {
      moved = false;
      return;
    }

    open();
  };

  const handleContextMenu = (event: MouseEvent, close: () => void) => {
    event.preventDefault();
    close();
  };

  return {
    get current() {
      return position.current;
    },
    get dragging() {
      return dragging;
    },
    get style() {
      return triggerStyle;
    },
    attach,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handleClick,
    handleContextMenu,
    set: (nextPosition) => {
      position.current = nextPosition;
    },
    reset: () => {
      position.current = null;
    },
  };
};
