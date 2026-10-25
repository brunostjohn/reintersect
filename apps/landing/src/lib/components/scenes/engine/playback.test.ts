import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createScenePlayback, PLAYBACK_LAG_STEP_MS } from "./playback";

const FRAME_MS = 16;

describe("scene playback", () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: [
        "setTimeout",
        "clearTimeout",
        "Date",
        "performance",
        "requestAnimationFrame",
        "cancelAnimationFrame",
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("completes a restored playback when the saved elapsed time exceeds its duration", () => {
    const updates: number[] = [];
    const onComplete = vi.fn();
    const playback = createScenePlayback({
      durationMs: 100,
      elapsedMs: 250,
      onUpdate: (elapsedMs) => updates.push(elapsedMs),
      onComplete,
    });

    playback.play();
    playback.play();

    expect(updates).toEqual([100]);
    expect(onComplete).toHaveBeenCalledOnce();
    playback.destroy();
  });

  it("restores a nonterminal elapsed position exactly", () => {
    const updates: number[] = [];
    const playback = createScenePlayback({
      durationMs: 1000,
      elapsedMs: 500,
      onUpdate: (elapsedMs) => updates.push(elapsedMs),
      onComplete: vi.fn(),
    });

    playback.play();
    vi.advanceTimersByTime(FRAME_MS);
    playback.pause();

    expect(updates).toHaveLength(1);
    expect(updates[0]).toBeGreaterThanOrEqual(500);
    expect(updates[0]).toBeLessThan(550);
    playback.destroy();
  });

  it("plays to completion on the animation frame clock", () => {
    const updates: number[] = [];
    const onComplete = vi.fn();
    const playback = createScenePlayback({
      durationMs: 40,
      elapsedMs: 0,
      onUpdate: (elapsedMs) => updates.push(elapsedMs),
      onComplete,
    });

    playback.play();
    vi.advanceTimersByTime(FRAME_MS * 4);

    expect(onComplete).toHaveBeenCalledOnce();
    expect(updates.at(-1)).toBe(40);
    expect(updates.filter((elapsedMs) => elapsedMs === 40)).toHaveLength(1);
    expect(
      updates.every((elapsedMs, index) => index === 0 || elapsedMs >= (updates[index - 1] ?? 0)),
    ).toBe(true);
    playback.destroy();
  });

  it("resumes from a paused position and completes once", () => {
    const updates: number[] = [];
    const onComplete = vi.fn();
    const playback = createScenePlayback({
      durationMs: 300,
      elapsedMs: 0,
      onUpdate: (elapsedMs) => updates.push(elapsedMs),
      onComplete,
    });

    playback.play();
    vi.advanceTimersByTime(FRAME_MS * 3);
    playback.pause();

    const pausedElapsed = updates.at(-1) ?? 0;
    expect(pausedElapsed).toBeGreaterThan(0);
    expect(pausedElapsed).toBeLessThan(300);

    vi.advanceTimersByTime(FRAME_MS * 3);
    expect(updates.at(-1)).toBe(pausedElapsed);

    playback.play();
    vi.advanceTimersByTime(FRAME_MS * 30);
    expect(onComplete).toHaveBeenCalledOnce();
    expect(updates.at(-1)).toBe(300);
    playback.destroy();
  });

  it("advances a single smoothed step after a long frame gap", () => {
    const updates: number[] = [];
    const playback = createScenePlayback({
      durationMs: 5000,
      elapsedMs: 0,
      onUpdate: (elapsedMs) => updates.push(elapsedMs),
      onComplete: vi.fn(),
    });

    playback.play();
    vi.advanceTimersByTime(FRAME_MS);
    const first = updates.at(-1) ?? 0;
    vi.advanceTimersByTime(2000);
    const afterGap = updates.find((elapsedMs) => elapsedMs > first) ?? 0;

    expect(afterGap - first).toBeLessThanOrEqual(PLAYBACK_LAG_STEP_MS + FRAME_MS);
    playback.destroy();
  });

  it("keeps restart playable after completion", () => {
    const updates: number[] = [];
    const onComplete = vi.fn();
    const playback = createScenePlayback({
      durationMs: 35,
      elapsedMs: 0,
      onUpdate: (elapsedMs) => updates.push(elapsedMs),
      onComplete,
    });

    playback.play();
    vi.advanceTimersByTime(FRAME_MS * 4);
    expect(onComplete).toHaveBeenCalledOnce();

    playback.restart();
    expect(updates.at(-1)).toBe(0);
    playback.play();
    vi.advanceTimersByTime(FRAME_MS * 4);

    expect(onComplete).toHaveBeenCalledTimes(2);
    expect(updates.at(-1)).toBe(35);
    playback.destroy();
  });

  it("does not complete after destroy", () => {
    const onComplete = vi.fn();
    const playback = createScenePlayback({
      durationMs: 300,
      elapsedMs: 0,
      onUpdate: vi.fn(),
      onComplete,
    });

    playback.play();
    vi.advanceTimersByTime(FRAME_MS * 2);
    playback.destroy();
    vi.advanceTimersByTime(FRAME_MS * 40);

    expect(onComplete).not.toHaveBeenCalled();
  });
  it("seeks while playing and keeps the clock running from the new position", () => {
    const updates: number[] = [];
    const playback = createScenePlayback({
      durationMs: 1000,
      elapsedMs: 0,
      onUpdate: (elapsedMs) => updates.push(elapsedMs),
      onComplete: vi.fn(),
    });

    playback.play();
    vi.advanceTimersByTime(FRAME_MS * 2);
    playback.seek(600);
    expect(updates.at(-1)).toBe(600);

    vi.advanceTimersByTime(FRAME_MS * 2);
    expect(updates.at(-1)).toBeGreaterThan(600);
    expect(updates.at(-1)).toBeLessThan(700);
    playback.destroy();
  });

  it("seeks a completed playback back into a playable position", () => {
    const updates: number[] = [];
    const onComplete = vi.fn();
    const playback = createScenePlayback({
      durationMs: 40,
      elapsedMs: 0,
      onUpdate: (elapsedMs) => updates.push(elapsedMs),
      onComplete,
    });

    playback.play();
    vi.advanceTimersByTime(FRAME_MS * 4);
    expect(onComplete).toHaveBeenCalledOnce();

    playback.seek(10);
    expect(updates.at(-1)).toBe(10);
    playback.play();
    vi.advanceTimersByTime(FRAME_MS * 4);

    expect(onComplete).toHaveBeenCalledTimes(2);
    expect(updates.at(-1)).toBe(40);
    playback.destroy();
  });

  it("clamps a seek and holds a paused position until play", () => {
    const updates: number[] = [];
    const playback = createScenePlayback({
      durationMs: 500,
      elapsedMs: 0,
      onUpdate: (elapsedMs) => updates.push(elapsedMs),
      onComplete: vi.fn(),
    });

    playback.seek(-20);
    expect(updates.at(-1)).toBe(0);
    playback.seek(320);
    vi.advanceTimersByTime(FRAME_MS * 4);

    expect(updates).toEqual([0, 320]);
    playback.destroy();
  });

  it("completes when a running playback seeks to its end", () => {
    const onComplete = vi.fn();
    const playback = createScenePlayback({
      durationMs: 500,
      elapsedMs: 0,
      onUpdate: vi.fn(),
      onComplete,
    });

    playback.play();
    vi.advanceTimersByTime(FRAME_MS);
    playback.seek(900);

    expect(onComplete).toHaveBeenCalledOnce();
    playback.destroy();
  });
});
