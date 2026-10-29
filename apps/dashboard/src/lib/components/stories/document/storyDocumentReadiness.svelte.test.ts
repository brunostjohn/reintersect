import { Duration } from "effect";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createStoryDocumentReadiness,
  STORY_DOCUMENT_READINESS_CAP,
  type StoryDocumentReadiness,
  type StoryDocumentReadinessOptions,
} from "./storyDocumentReadiness.svelte";

const CAP_MS = Duration.toMillis(STORY_DOCUMENT_READINESS_CAP);

const cleanups = new Set<() => void>();

const readinessRoot = (options?: StoryDocumentReadinessOptions) => {
  const holder: { current: StoryDocumentReadiness | null } = { current: null };
  const cleanup = $effect.root(() => {
    holder.current = createStoryDocumentReadiness(options);
  });

  cleanups.add(cleanup);
  flushSync();

  if (holder.current === null) throw new Error("readiness was not created");

  return holder.current;
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  for (const cleanup of cleanups) cleanup();
  cleanups.clear();
  vi.useRealTimers();
});

describe("story document readiness", () => {
  it("is settled and revealed when nothing registers", () => {
    const readiness = readinessRoot();

    expect(readiness.settled).toBe(true);
    expect(readiness.revealed).toBe(true);
  });

  it("waits for every registered key, then reveals", () => {
    const readiness = readinessRoot();
    const first = readiness.register("live:conversations");
    const second = readiness.register("message-run");

    flushSync();
    expect(readiness.settled).toBe(false);

    first();
    flushSync();
    expect(readiness.settled).toBe(false);

    second();
    flushSync();
    expect(readiness.settled).toBe(true);
  });

  it("tracks two registrations under the same key separately", () => {
    const readiness = readinessRoot();
    const staticCopy = readiness.register("live:people");
    const liveCopy = readiness.register("live:people");

    staticCopy();
    flushSync();
    expect(readiness.settled).toBe(false);

    liveCopy();
    flushSync();
    expect(readiness.settled).toBe(true);
  });

  it("caps 1.5 s after the first registration even while keys are pending", () => {
    const readiness = readinessRoot();

    readiness.register("live:activity");
    vi.advanceTimersByTime(CAP_MS - 1);
    flushSync();
    expect(readiness.capped).toBe(false);

    readiness.register("message-run");
    vi.advanceTimersByTime(1);
    flushSync();
    expect(readiness.capped).toBe(true);
    expect(readiness.settled).toBe(false);
    expect(readiness.revealed).toBe(true);
  });

  it("stays revealed once a later block registers", () => {
    const readiness = readinessRoot();
    const done = readiness.register("live:settled");

    done();
    flushSync();
    expect(readiness.revealed).toBe(true);

    readiness.register("live:decisions");
    flushSync();
    expect(readiness.settled).toBe(false);
    expect(readiness.revealed).toBe(true);
  });

  it("calling done twice is harmless", () => {
    const readiness = readinessRoot();
    const done = readiness.register("live:conversations");

    done();
    done();
    flushSync();
    expect(readiness.settled).toBe(true);
  });

  it("waits to be armed before it reveals an empty document", () => {
    const readiness = readinessRoot({ armed: false });

    expect(readiness.settled).toBe(true);
    expect(readiness.revealed).toBe(false);

    readiness.arm();
    flushSync();
    expect(readiness.revealed).toBe(true);
  });

  it("holds an armed document until the blocks that registered before arming settle", () => {
    const readiness = readinessRoot({ armed: false });
    const done = readiness.register("live:people");

    readiness.arm();
    flushSync();
    expect(readiness.revealed).toBe(false);

    done();
    flushSync();
    expect(readiness.revealed).toBe(true);
  });
});
