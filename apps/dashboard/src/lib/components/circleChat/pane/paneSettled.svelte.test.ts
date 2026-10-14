import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import PaneSettledHarness from "./PaneSettledHarness.test.svelte";

const idle = async () => {
  flushSync();
  await new Promise((resolve) => setTimeout(resolve, 0));
  flushSync();
};

afterEach(() => {
  document.body.replaceChildren();
});

describe("PaneSettled", () => {
  it("settles on the first idle when the pane mounts without a slide", async () => {
    const harness = mount(PaneSettledHarness, { target: document.body, props: {} });
    flushSync();

    expect(harness.snapshot()).toStrictEqual({ settled: false, sliding: false });

    await idle();

    expect(harness.snapshot()).toStrictEqual({ settled: true, sliding: false });

    await unmount(harness);
  });

  it("stays unsettled through the pending open and the slide, then settles once it lands", async () => {
    const motion = $state({ opening: true, moving: false });
    const harness = mount(PaneSettledHarness, { target: document.body, props: { motion } });

    await idle();

    expect(harness.snapshot()).toStrictEqual({ settled: false, sliding: true });

    motion.opening = false;
    motion.moving = true;
    await idle();

    expect(harness.snapshot()).toStrictEqual({ settled: false, sliding: true });

    motion.moving = false;
    await idle();

    expect(harness.snapshot()).toStrictEqual({ settled: true, sliding: false });

    await unmount(harness);
  });
});
