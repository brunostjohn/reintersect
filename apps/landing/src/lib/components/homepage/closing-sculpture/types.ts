export interface SculptureFrame {
  elapsedMs: number;
  deltaMs: number;
  pointerX: number;
  pointerY: number;
  pointerCanvasX: number;
  pointerCanvasY: number;
  pointerActive: boolean;
  scrollDelta: number;
  impulseX: number;
  impulseY: number;
  width: number;
  height: number;
  compact: boolean;
}

export interface SculptureScene {
  render: (frame: SculptureFrame) => boolean;
  dispose: () => void;
}

export interface SculptureController {
  assemble: () => void;
  setSuspended: (suspended: boolean) => void;
  destroy: () => void;
}

export interface PebbleTransform {
  x: number;
  y: number;
  z: number;
  rotationX: number;
  rotationY: number;
  rotationZ: number;
}
