export type SceneId = "hero" | "knows" | "waiting" | "decision" | "agent" | "remembers" | "calls";

export const SCENE_IDS: readonly SceneId[] = [
  "hero",
  "knows",
  "waiting",
  "decision",
  "agent",
  "remembers",
  "calls",
];

export interface SceneBeat {
  id: string;
  at: number;
  settledAt?: number;
}

export type CameraAlign = "center" | "start";

export interface CameraCue {
  key: string;
  target: string | null;
  zoom: number;
  progress: number;
  align?: CameraAlign;
  margin?: number;
  compactTarget?: string | null;
  compact?: CameraCue;
}

export interface CursorCue {
  from: string;
  target: string;
  trackTarget?: boolean;
  travel: number;
  press: number;
  opacity: number;
}

export interface DitherCue {
  order: number;
  find: { target: string; strength: number } | null;
}

export interface SceneFrame<TState> {
  state: TState;
  camera: CameraCue;
  cursor: CursorCue;
  dither: DitherCue;
}

export interface SceneTimeline<TState> {
  id: SceneId;
  durationMs: number;
  beats: readonly SceneBeat[];
  posterMs?: number;
  frameAt: (elapsedMs: number) => SceneFrame<TState>;
}

export interface SceneCanvasProps<TState> {
  state: TState;
  compact: boolean;
  active: boolean;
  elapsedMs: number;
}

export type ScenePlaybackStatus = "ready" | "playing" | "paused" | "finished";

export interface SceneRegistration {
  id: SceneId;
  element: HTMLElement;
  minVisibility?: number;
  onActive: (active: boolean) => void;
  onReset?: () => void;
}

export interface SceneCoordinator {
  register: (registration: SceneRegistration) => () => void;
  update: (
    id: SceneId,
    state: { manualPaused: boolean; completed: boolean; suspended?: boolean },
  ) => void;
  replay: (id: SceneId) => void;
  setSuspended: (suspended: boolean) => void;
}
