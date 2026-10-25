export interface TouchGesturePoint {
  clientX: number;
  clientY: number;
}

export type TouchPointerType = "touch" | "pen";

export interface TouchGestureRelease {
  velocityX: number;
  velocityY: number;
  tap: boolean;
  pointerType: TouchPointerType;
}

export interface TouchGestureOptions {
  element: HTMLElement;
  enabled: () => boolean;
  onEngage: (point: TouchGesturePoint) => void;
  onMove: (point: TouchGesturePoint) => void;
  onRelease: (release: TouchGestureRelease) => void;
}

export interface TouchGestureController {
  destroy: () => void;
}
