import type { StoryShareGate } from "./types";
import { Duration } from "effect";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createStoryDocumentReadiness,
  STORY_DOCUMENT_READINESS_CAP,
  type StoryDocumentReadiness,
} from "$lib/components/stories/document/storyDocumentReadiness.svelte";
import { StoryShareHold } from "./storyShareHold.svelte";

const CAP_MS = Duration.toMillis(STORY_DOCUMENT_READINESS_CAP);

const cleanups = new Set<() => void>();

interface Mounted {
  readonly readiness: StoryDocumentReadiness | undefined;
  readonly hold: StoryShareHold;
  readonly gate: { known: boolean; shareable: boolean };
}

interface MountOptions {
  readonly gate: StoryShareGate;
  readonly withReadiness?: boolean;
}

const mount = ({ gate: initial, withReadiness = true }: MountOptions) => {
  const gate = $state({ ...initial });
  const holder: { current?: Mounted } = {};
  const cleanup = $effect.root(() => {
    const readiness = withReadiness ? createStoryDocumentReadiness() : undefined;

    holder.current = { readiness, hold: new StoryShareHold({ readiness, gate: () => gate }), gate };
  });

  cleanups.add(cleanup);
  flushSync();

  if (holder.current === undefined) throw new Error("share hold was not created");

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

describe("story share hold", () => {
  it("holds the first paint until the share gate is known, then shows the pill on it", () => {
    const { readiness, hold, gate } = mount({ gate: { known: false, shareable: false } });

    expect(readiness?.settled).toBe(false);
    expect(readiness?.revealed).toBe(false);
    expect(hold.visible).toBe(false);

    gate.known = true;
    gate.shareable = true;
    flushSync();

    expect(readiness?.settled).toBe(true);
    expect(readiness?.revealed).toBe(true);
    expect(hold.visible).toBe(true);
  });

  it("paints without the pill when the gate says no, and never holds a known gate", () => {
    const refused = mount({ gate: { known: true, shareable: false } });

    expect(refused.readiness?.revealed).toBe(true);
    expect(refused.hold.visible).toBe(false);

    const shared = mount({ gate: { known: true, shareable: true } });

    expect(shared.readiness?.settled).toBe(true);
    expect(shared.hold.visible).toBe(true);
  });

  it("keeps the pill hidden for the visit when the gate lands after the cap", () => {
    const { readiness, hold, gate } = mount({ gate: { known: false, shareable: false } });

    vi.advanceTimersByTime(CAP_MS);
    flushSync();

    expect(readiness?.capped).toBe(true);
    expect(readiness?.revealed).toBe(true);
    expect(hold.visible).toBe(false);

    gate.known = true;
    gate.shareable = true;
    flushSync();

    expect(readiness?.settled).toBe(true);
    expect(hold.visible).toBe(false);
  });

  it("hides the pill once sharing stops being possible, and never brings it back late", () => {
    const { hold, gate } = mount({ gate: { known: true, shareable: true } });

    gate.shareable = false;
    flushSync();
    expect(hold.visible).toBe(false);

    gate.known = false;
    flushSync();
    gate.known = true;
    gate.shareable = true;
    flushSync();
    expect(hold.visible).toBe(false);
  });

  it("without a story document shows the pill only if the gate is known from the start", () => {
    expect(
      mount({ gate: { known: true, shareable: true }, withReadiness: false }).hold.visible,
    ).toBe(true);

    const late = mount({ gate: { known: false, shareable: false }, withReadiness: false });

    late.gate.known = true;
    late.gate.shareable = true;
    flushSync();
    expect(late.hold.visible).toBe(false);
  });

  it("releases its hold on the page when it goes away before the gate is known", () => {
    const { readiness } = mount({ gate: { known: true, shareable: false } });
    const holder: { hold?: StoryShareHold } = {};
    const cleanup = $effect.root(() => {
      holder.hold = new StoryShareHold({
        readiness,
        gate: () => ({ known: false, shareable: false }),
      });
    });

    flushSync();
    expect(readiness?.settled).toBe(false);

    cleanup();
    flushSync();
    expect(readiness?.settled).toBe(true);
  });
});
