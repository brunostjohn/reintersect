import type { CameraAlign, DitherCue, SceneBeat, SceneId } from "$lib/components/scenes/types";

export type Easing = (value: number) => number;

export interface CubicBezierPoints {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface SceneCameraMove {
  target: string | null;
  zoom?: number;
  align?: CameraAlign;
  margin?: number;
  compactTarget?: string | null;
  compactOnly?: boolean;
}

export interface SceneStep<TId extends string = string> {
  id: TId;
  durationMs: number;
  readHoldMs?: number;
  beat?: boolean;
  camera?: SceneCameraMove;
  click?: string;
  hover?: string;
  dither?: Partial<DitherCue>;
}

export interface SceneCue<TId extends string = string> {
  id: TId;
  step: SceneStep<TId>;
  at: number;
  enteredAt: number;
  readAt: number;
  end: number;
}

export interface ScenePointerCue {
  at: number;
  target: string;
  fadeAt: number;
  hover: boolean;
}

export interface SceneDitherCue {
  at: number;
  from: DitherCue;
  to: DitherCue;
}

export interface SceneTrack<TId extends string = string> {
  cues: readonly SceneCue<TId>[];
  cameras: readonly SceneCue<TId>[];
  pointers: readonly ScenePointerCue[];
  dithers: readonly SceneDitherCue[];
  beats: readonly SceneBeat[];
  durationMs: number;
}

export interface SceneSpan {
  delayMs?: number;
  durationMs: number;
  easing?: Easing;
}

export interface SceneClock<TId extends string = string> {
  elapsedMs: number;
  cue: (id: TId) => SceneCue<TId>;
  progress: (id: TId, easing?: Easing) => number;
  span: (id: TId, span: SceneSpan) => number;
  since: (id: TId) => number;
  reached: (id: TId) => boolean;
}

export interface BuildSceneTimelineOptions<TState, TId extends string> {
  id: SceneId;
  steps: readonly SceneStep<TId>[];
  state: (clock: SceneClock<TId>) => TState;
  dither?: (clock: SceneClock<TId>, cue: DitherCue) => DitherCue;
  posterBefore?: TId;
}

export interface ScenePlayback {
  play: () => void;
  pause: () => void;
  seek: (elapsedMs: number) => void;
  restart: () => void;
  destroy: () => void;
}

export interface ScenePlaybackOptions {
  durationMs: number;
  elapsedMs: number;
  onUpdate: (elapsedMs: number) => void;
  onComplete: () => void;
}

export interface CameraView {
  x: number;
  y: number;
  scale: number;
}

export interface CameraBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CameraViewport {
  width: number;
  height: number;
  compact: boolean;
  canvasWidth: number;
  canvasHeight: number;
}

export interface CameraReport {
  view: CameraView;
  findX: number | null;
}

export interface CameraRequest {
  key: string;
  target: string | null;
  zoom: number;
  align?: CameraAlign;
  margin?: number;
}

export interface CameraPlan {
  key: string;
  signature: string;
  extent: number;
  snap: number;
  resolved: boolean;
  anchor: "start" | "end";
  from: CameraView;
  to: CameraView;
  fromEnd: number;
  toEnd: number;
}

export interface FindMeasurement {
  target: string;
  signature: string;
  box: CameraBox;
}
