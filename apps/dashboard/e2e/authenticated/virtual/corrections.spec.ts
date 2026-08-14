import { expect, expectNoBoundary, settleSurface, test } from "$e2e/fixtures/virtualLists";
import { MIGRATED_SURFACES } from "./migratedSurfaces";

interface CorrectionFrame {
  batches: number;
  signFlip: boolean;
}

for (const surface of MIGRATED_SURFACES) {
  test(`programmatic scroll corrections stay batched per frame on ${surface.name}`, async ({
    virtualContext,
  }) => {
    test.setTimeout(150_000);
    const page = await virtualContext.newPage();
    await page.addInitScript(() => {
      const frames: { batches: number; signFlip: boolean }[] = [];
      let writes: number[] = [];
      let batches = 0;
      let taskOpen = false;
      let capturing = false;
      Object.assign(window, {
        __harnessScroll: false,
        __corrections: {
          frames,
          start() {
            capturing = true;
          },
          stop() {
            capturing = false;
          },
        },
      });
      const flagged = () => (window as unknown as { __harnessScroll: boolean }).__harnessScroll;
      const note = (element: Element, target: number) => {
        if (!capturing || flagged()) return;
        if (element.id !== "main-content") return;
        const delta = target - element.scrollTop;
        if (!taskOpen) {
          taskOpen = true;
          batches += 1;
          queueMicrotask(() => {
            taskOpen = false;
          });
        }
        writes.push(delta);
      };
      const proto = Element.prototype;
      const descriptor = Object.getOwnPropertyDescriptor(proto, "scrollTop");
      if (descriptor?.get !== undefined && descriptor.set !== undefined) {
        const originalGet = descriptor.get;
        const originalSet = descriptor.set;
        Object.defineProperty(proto, "scrollTop", {
          configurable: true,
          get() {
            return originalGet.call(this);
          },
          set(value: number) {
            note(this as Element, Number(value));
            originalSet.call(this, value);
          },
        });
      }
      const originalScrollTo = proto.scrollTo;
      proto.scrollTo = function scrollToProbe(
        this: Element,
        ...args: [ScrollToOptions?] | [number, number]
      ) {
        const [first, second] = args;
        const top = typeof first === "object" ? first?.top : second;
        if (typeof top === "number") note(this, top);
        return originalScrollTo.apply(this, args as [number, number]);
      };
      const originalScrollBy = proto.scrollBy;
      proto.scrollBy = function scrollByProbe(
        this: Element,
        ...args: [ScrollToOptions?] | [number, number]
      ) {
        const [first, second] = args;
        const top = typeof first === "object" ? first?.top : second;
        if (typeof top === "number") note(this, this.scrollTop + top);
        return originalScrollBy.apply(this, args as [number, number]);
      };
      const tick = () => {
        if (capturing && (batches > 0 || writes.length > 0)) {
          const signFlip = writes.some(
            (delta, at) =>
              at > 0 &&
              Math.sign(delta) !== 0 &&
              Math.sign(writes[at - 1]) !== 0 &&
              Math.sign(delta) !== Math.sign(writes[at - 1]),
          );
          frames.push({ batches, signFlip });
        }
        writes = [];
        batches = 0;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });

    await page.goto(surface.url, { waitUntil: "load" });
    await settleSurface(page);
    await page.evaluate(() => {
      (window as unknown as { __corrections: { start: () => void } }).__corrections.start();
    });

    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          const main = document.getElementById("main-content");
          if (!main) throw new Error("main-content missing");
          const flags = window as unknown as { __harnessScroll: boolean };
          const start = performance.now();
          const step = () => {
            flags.__harnessScroll = true;
            main.scrollTop += 18;
            flags.__harnessScroll = false;
            if (performance.now() - start < 12_000) requestAnimationFrame(step);
            else resolve();
          };
          requestAnimationFrame(step);
        }),
    );

    await page.evaluate(() => {
      const main = document.getElementById("main-content");
      if (!main) throw new Error("main-content missing");
      const flags = window as unknown as { __harnessScroll: boolean };
      flags.__harnessScroll = true;
      main.scrollTop = main.scrollHeight * 0.5;
      flags.__harnessScroll = false;
    });
    await page.waitForTimeout(5000);

    const frames: CorrectionFrame[] = await page.evaluate(() => {
      const capture = (
        window as unknown as {
          __corrections: { frames: { batches: number; signFlip: boolean }[]; stop: () => void };
        }
      ).__corrections;
      capture.stop();
      return capture.frames;
    });

    const overBudget = frames.filter((frame) => frame.batches > 1);
    expect(overBudget).toEqual([]);
    const flipping = frames.filter((frame) => frame.signFlip);
    expect(flipping).toEqual([]);

    await expectNoBoundary(page);
  });
}
