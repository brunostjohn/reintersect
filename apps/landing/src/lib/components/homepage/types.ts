import type { DemoCursor, DemoState } from "$lib/components/homepage/product/types";

export type ChapterId = "discuss" | "decide" | "remember" | "build";

export interface ChapterDefinition {
  id: ChapterId;
  label: string;
  title: string;
  introduction: string;
  description: string;
}

export interface ChapterFrame {
  state: DemoState;
  cursor: DemoCursor;
}

export interface ChapterFrameOptions {
  chapter: ChapterId;
  elapsedMs: number;
}

export interface ChapterPlayback {
  play: () => void;
  pause: () => void;
  restart: () => void;
  destroy: () => void;
}

export interface ChapterPlaybackOptions {
  durationMs: number;
  elapsedMs: number;
  onUpdate: (elapsedMs: number) => void;
  onComplete: () => void;
}

export interface ChapterRegistration {
  id: ChapterId;
  element: HTMLElement;
  onActive: (active: boolean) => void;
  onReset?: () => void;
}

export interface ChapterCoordinator {
  register: (registration: ChapterRegistration) => () => void;
  update: (
    id: ChapterId,
    state: { manualPaused: boolean; completed: boolean; suspended?: boolean },
  ) => void;
  replay: (id: ChapterId) => void;
  setSuspended: (suspended: boolean) => void;
}

export interface ChapterBeat {
  id: string;
  at: number;
}

export interface ChapterSceneMetrics {
  durationMs: number;
  compact: boolean;
}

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
