import type { ScenePlayback, ScenePlaybackOptions } from "./types";

export const PLAYBACK_LAG_THRESHOLD_MS = 500;
export const PLAYBACK_LAG_STEP_MS = 33;

const smoothDelta = (delta: number) =>
  delta > PLAYBACK_LAG_THRESHOLD_MS ? PLAYBACK_LAG_STEP_MS : Math.max(0, delta);

export const createScenePlayback = ({
  durationMs,
  elapsedMs,
  onUpdate,
  onComplete,
}: ScenePlaybackOptions): ScenePlayback => {
  const duration = Number.isFinite(durationMs) ? Math.max(0, durationMs) : 0;
  const clampElapsed = (value: number) =>
    Number.isFinite(value) ? Math.max(0, Math.min(value, duration)) : 0;
  const runtime = {
    elapsedMs: clampElapsed(elapsedMs),
    frame: 0,
    previousTime: 0,
    completed: false,
    destroyed: false,
    terminalUpdateSent: false,
  };

  const update = () => {
    const value = clampElapsed(runtime.elapsedMs);
    if (value >= duration) runtime.terminalUpdateSent = true;
    onUpdate(value);
  };

  const complete = () => {
    if (runtime.destroyed || runtime.completed) return;

    runtime.completed = true;
    if (!runtime.terminalUpdateSent) {
      runtime.terminalUpdateSent = true;
      onUpdate(duration);
    }
    onComplete();
  };

  const cancelFrame = () => {
    cancelAnimationFrame(runtime.frame);
    runtime.frame = 0;
    runtime.previousTime = 0;
  };

  const tick = () => {
    runtime.frame = 0;
    if (runtime.destroyed || runtime.completed) return;

    const now = performance.now();
    const delta = runtime.previousTime ? smoothDelta(now - runtime.previousTime) : 0;
    runtime.previousTime = now;
    runtime.elapsedMs = Math.min(duration, runtime.elapsedMs + delta);
    update();
    if (runtime.elapsedMs >= duration) {
      runtime.previousTime = 0;
      complete();
      return;
    }

    runtime.frame = requestAnimationFrame(tick);
  };

  return {
    play: () => {
      if (runtime.destroyed || runtime.completed) return;
      if (duration === 0 || runtime.elapsedMs >= duration) {
        complete();
        return;
      }
      if (runtime.frame) return;

      runtime.previousTime = performance.now();
      runtime.frame = requestAnimationFrame(tick);
    },
    pause: () => {
      if (runtime.destroyed || runtime.completed) return;

      cancelFrame();
    },
    seek: (value) => {
      if (runtime.destroyed) return;

      runtime.elapsedMs = clampElapsed(value);
      runtime.completed = false;
      runtime.terminalUpdateSent = false;
      if (runtime.frame) runtime.previousTime = performance.now();
      update();
      if (runtime.frame && runtime.elapsedMs >= duration) {
        cancelFrame();
        complete();
      }
    },
    restart: () => {
      if (runtime.destroyed) return;

      cancelFrame();
      runtime.elapsedMs = 0;
      runtime.completed = false;
      runtime.terminalUpdateSent = false;
      onUpdate(0);
    },
    destroy: () => {
      if (runtime.destroyed) return;

      runtime.destroyed = true;
      cancelFrame();
    },
  };
};
