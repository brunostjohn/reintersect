import type { PassportCapture } from "#types.ts";
import type { StoryControllerOptions } from "./controller.svelte";
import type { StoryClock } from "./types";
import { tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makePassportFixture, PASSPORT_FIXTURES } from "#fixtures/passportFixtures.ts";
import { toScene } from "#model/scene.ts";
import { readoutAt } from "#model/series.ts";
import { StoryController } from "./controller.svelte";
import { HOLD_MS } from "./input";

const capture = vi.fn<PassportCapture>();

const scene = toScene(makePassportFixture(PASSPORT_FIXTURES.typical));

const FRAME_MS = 16;

interface FakeTimer {
  readonly at: number;
  readonly callback: () => void;
  readonly state: { done: boolean };
}

const makeClock = () => {
  const now = { value: 0 };
  const frames = new Map<number, () => void>();
  const timers: FakeTimer[] = [];
  const ids = { next: 0 };

  const clock: StoryClock = {
    now: () => now.value,
    frame: (callback) => {
      const id = ids.next;

      ids.next += 1;
      frames.set(id, callback);

      return () => frames.delete(id);
    },
    delay: (callback, ms) => {
      const timer = { at: now.value + ms, callback, state: { done: false } };

      timers.push(timer);

      return () => {
        timer.state.done = true;
      };
    },
  };

  const step = (ms: number) => {
    now.value += ms;

    for (const timer of timers.filter((due) => !due.state.done && due.at <= now.value)) {
      timer.state.done = true;
      timer.callback();
    }

    const queued = [...frames.values()];

    frames.clear();

    for (const callback of queued) callback();
  };

  const advance = (ms: number, stepMs = FRAME_MS) => {
    for (const _ of Array.from({ length: Math.ceil(ms / stepMs) })) step(stepMs);
  };

  return { clock, advance, pending: () => frames.size };
};

const mounted: Array<() => void> = [];

const setup = async (overrides: Partial<StoryControllerOptions> = {}) => {
  const { clock, advance, pending } = makeClock();
  const requested = { frames: 0 };
  const controller = new StoryController({
    scene,
    reducedMotion: () => false,
    source: "menu",
    capture,
    landedMs: () => scene.bearer.joinedAtMs,
    requestFrame: () => {
      requested.frames += 1;
    },
    clock,
    ...overrides,
  });
  const layer = document.createElement("div");

  vi.spyOn(layer, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 1000, 800));
  document.body.append(layer);

  const detach = controller.attach(layer);

  mounted.push(() => {
    detach?.();
    controller.destroy();
    layer.remove();
  });
  await tick();
  controller.start();
  advance(FRAME_MS);

  return { controller, advance, pending, layer, requested };
};

const pointer = (target: Element, type: string, clientX: number) =>
  target.dispatchEvent(
    new PointerEvent(type, { clientX, clientY: 200, pointerId: 1, isPrimary: true, bubbles: true }),
  );

const tap = (target: Element, clientX: number) => {
  pointer(target, "pointerdown", clientX);
  pointer(target, "pointerup", clientX);
};

const press = (key: string, target: EventTarget = window) =>
  target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));

const setHidden = (hidden: boolean) => {
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
  document.dispatchEvent(new Event("visibilitychange"));
};

afterEach(() => {
  for (const unmount of mounted.splice(0)) unmount();

  setHidden(false);
  capture.mockReset();
});

describe("StoryController taps", () => {
  it("goes forward on the right and back in the left 30%", async () => {
    const { controller, layer, advance } = await setup();

    tap(layer, 700);
    expect(controller.index).toBe(1);

    tap(layer, 290);
    expect(controller.index).toBe(0);

    advance(400);
    tap(layer, 120);
    expect([controller.index, controller.elapsedMs]).toEqual([0, 0]);
  });

  it("pauses while held and resumes on release without moving", async () => {
    const { controller, layer, advance } = await setup();

    pointer(layer, "pointerdown", 700);
    advance(HOLD_MS + FRAME_MS);

    const heldAt = controller.elapsedMs;

    advance(500);
    expect([controller.held, controller.playing, controller.elapsedMs]).toEqual([
      true,
      false,
      heldAt,
    ]);

    pointer(layer, "pointerup", 700);
    advance(100);
    expect(controller.index).toBe(0);
    expect(controller.held).toBe(false);
    expect(controller.elapsedMs).toBeGreaterThan(heldAt);
  });

  it("ignores a drag", async () => {
    const { controller, layer } = await setup();

    pointer(layer, "pointerdown", 700);
    pointer(layer, "pointermove", 740);
    pointer(layer, "pointerup", 740);

    expect(controller.index).toBe(0);
  });
});

describe("StoryController keys and visibility", () => {
  it("moves with the arrows, pauses with Space and skips with Escape", async () => {
    const { controller } = await setup();

    press("ArrowRight");
    expect(controller.index).toBe(1);

    press("ArrowLeft");
    expect(controller.index).toBe(0);

    press(" ");
    expect(controller.paused).toBe(true);

    press(" ");
    expect(controller.paused).toBe(false);

    press("Escape");
    expect(controller.mode).toBe("cover");
    expect(capture).toHaveBeenCalledWith("passport_story_completed", {
      ended_by: "skipped",
      last_segment: "time_lapse",
      duration_ms: expect.any(Number),
    });
  });

  it("leaves Space to a focused control", async () => {
    const { controller } = await setup();
    const button = document.createElement("button");

    document.body.append(button);
    press(" ", button);
    button.remove();

    expect(controller.paused).toBe(false);
  });

  it("pauses while the page is hidden", async () => {
    const { controller, advance } = await setup();

    advance(100);
    setHidden(true);

    const hiddenAt = controller.elapsedMs;

    advance(400);
    expect([controller.playing, controller.elapsedMs]).toEqual([false, hiddenAt]);

    setHidden(false);
    advance(100);
    expect(controller.elapsedMs).toBeGreaterThan(hiddenAt);
  });
});

describe("StoryController analytics and frames", () => {
  it("reports the start once, on the first tick after start", async () => {
    const { advance } = await setup({ source: "import" });

    advance(500);

    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith("passport_story_started", {
      source: "import",
      chapter_count: 3,
      graph_size: "under_2000",
    });
  });

  it("reports a finished story once and lands on the cover", async () => {
    const { controller, advance } = await setup();
    const total = controller.segments.reduce((sum, segment) => sum + segment.durationMs, 0);

    advance(total + 2000, 100);

    const completed = capture.mock.calls.filter(([event]) => event === "passport_story_completed");

    expect(controller.mode).toBe("cover");
    expect(completed).toEqual([
      [
        "passport_story_completed",
        { ended_by: "finished", last_segment: "decisions", duration_ms: expect.any(Number) },
      ],
    ]);
  });

  it("keeps playing when analytics throws", async () => {
    capture.mockImplementation(() => {
      throw new Error("capture failed");
    });

    const { controller, advance } = await setup();

    advance(controller.segments[0].durationMs + 200, 100);

    expect(controller.index).toBe(1);
  });

  it("requests a stage frame on every tick and goes quiet off the story", async () => {
    const { controller, advance, requested, pending } = await setup();
    const before = requested.frames;

    advance(10 * FRAME_MS);
    expect(requested.frames - before).toBe(10);

    controller.skip();
    controller.explore();
    advance(100);

    const settled = requested.frames;

    advance(500);
    expect(requested.frames).toBe(settled);
    expect(pending()).toBe(0);
  });

  it("reads the time-lapse readout at the landed story time and the rest at the end", async () => {
    const landed = $state({ ms: scene.bearer.joinedAtMs });
    const { controller } = await setup({ landedMs: () => landed.ms });
    const midway = (scene.bearer.joinedAtMs + scene.endMs) / 2;

    expect(controller.readout).toEqual(readoutAt(scene, scene.bearer.joinedAtMs));

    landed.ms = midway;
    expect(controller.readout).toEqual(readoutAt(scene, midway));

    controller.next();
    expect(controller.readout).toEqual(readoutAt(scene, scene.endMs));
  });
});
