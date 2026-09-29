import { flushSync } from "svelte";
import { describe, expect, test, vi } from "vitest";
import {
  baseOptions,
  createDom,
  createRow,
  fireResize,
  mountAdapter,
  type TestOptions,
} from "#__test__/harness.svelte";
import { measureRow } from "./measureRow.attachment";
import { NotifyBridge } from "./notifyBridge.svelte";

describe("RunesVirtualizer", () => {
  test("a sync core notification from outside a flush commits in the same stack, until dispose", () => {
    const dom = createDom();
    const options: TestOptions = { ...baseOptions(dom), initialOffset: 600 };
    const mounted = mountAdapter(dom, () => options);

    const row = createRow(dom, 20, 20);
    mounted.adapter.measureElement(row.node);
    flushSync();

    row.size.height = 52;
    const beatsBefore = mounted.heartbeat();
    fireResize(row.node, 52);

    expect(mounted.heartbeat()).toBe(beatsBefore + 1);
    expect(dom.sizer.style.height).toBe("1032px");
    expect(dom.writes.at(-1)).toEqual({ top: 632, applied: 600, sizerHeight: 1000 });
    expect(dom.hasOffsetObserver()).toBe(true);

    mounted.dispose();

    expect(dom.hasOffsetObserver()).toBe(false);

    const writesAfter = dom.writes.length;
    dom.deliverScroll();

    expect(dom.writes.length).toBe(writesAfter);
  });

  test("a compensation echo during a backward gesture keeps the gesture latched", () => {
    const dom = createDom();
    const options: TestOptions = { ...baseOptions(dom), initialOffset: 600 };
    const mounted = mountAdapter(dom, () => options);
    dom.deliverScroll();

    dom.userScroll(500);
    flushSync();

    expect(mounted.adapter.isScrolling).toBe(true);
    expect(mounted.adapter.scrollDirection).toBe("backward");

    const row = createRow(dom, 10, 60);
    const writesBefore = dom.writes.length;
    mounted.adapter.measureElement(row.node);
    flushSync();
    fireResize(row.node, 60);

    expect(dom.writes.length).toBe(writesBefore + 1);

    dom.deliverScroll(true);
    flushSync();

    expect(mounted.adapter.isScrolling).toBe(true);
    expect(mounted.adapter.scrollDirection).toBe("backward");

    row.size.height = 80;
    fireResize(row.node, 80);

    expect(dom.writes.length).toBe(writesBefore + 1);
    mounted.dispose();
  });

  test("a stale idle notification cannot erase an above-fold size correction", () => {
    const dom = createDom();
    const idle = { emit: () => {} };
    const mounted = mountAdapter(dom, () => ({
      ...baseOptions(dom),
      initialOffset: 600,
      stationaryReader: true,
      observeElementOffset: (instance, callback) => {
        idle.emit = () => callback(500, false);
        return dom.observeElementOffset(instance, callback);
      },
    }));
    dom.userScroll(500);
    flushSync();

    const grown = createRow(dom, 10, 60);
    const shrunk = createRow(dom, 11, 10);
    mounted.adapter.measureElement(grown.node);
    mounted.adapter.measureElement(shrunk.node);
    fireResize(grown.node, 60);
    const observe = vi.fn();
    mounted.adapter.ledger.subscribe(observe);
    idle.emit();

    expect(observe).not.toHaveBeenCalled();

    fireResize(shrunk.node, 10);
    dom.deliverScroll(true);

    expect(dom.element.scrollTop).toBe(530);
    expect(mounted.adapter.scrollOffset).toBe(530);
    expect(observe).toHaveBeenLastCalledWith("programmatic", 530);
    mounted.dispose();
  });

  test("scrollToIndex issued alongside a count change lands on the new layout", async () => {
    const dom = createDom();
    let count = $state(50);
    const mounted = mountAdapter(dom, () => ({ ...baseOptions(dom), count }));

    count = 200;
    const writesBefore = dom.writes.length;
    mounted.adapter.scrollToIndex(199, { align: "end" });

    expect(dom.writes.length).toBe(writesBefore);

    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(dom.writes.at(-1)).toEqual({ top: 3600, applied: 3600, sizerHeight: 4000 });
    mounted.dispose();
  });

  test("user effects stay alive across external mutate-and-flush sequences", async () => {
    const dom = createDom();
    let count = $state(50);
    const mounted = mountAdapter(dom, () => ({ ...baseOptions(dom), count }));

    mounted.adapter.measure();
    flushSync();
    mounted.adapter.scrollToIndex(10, { align: "start" });
    flushSync();
    await new Promise((resolve) => setTimeout(resolve, 0));

    const beats = mounted.heartbeat();
    count = 51;
    flushSync();

    expect(mounted.heartbeat()).toBe(beats + 1);
    expect(mounted.adapter.totalSize).toBe(51 * 20);
    mounted.dispose();
  });

  test("measureRow stamps data-index, re-measures key upgrades, and drops synthetic sizes", () => {
    const dom = createDom();
    let keyAt5 = $state<string>("s:5");
    const mounted = mountAdapter(dom, () => {
      const key5 = keyAt5;
      return {
        ...baseOptions(dom),
        count: 10,
        initialOffset: 600,
        getItemKey: (i) => (i === 5 ? key5 : i),
      };
    });

    const row = createRow(dom, 5, 42);
    row.node.removeAttribute("data-index");
    const detachRow = $effect.root(() => {
      $effect(() => measureRow(mounted.adapter, () => 5)(row.node));
    });
    flushSync();

    expect(row.node.getAttribute("data-index")).toBe("5");
    expect(mounted.adapter.totalSize).toBe(9 * 20 + 42);

    row.size.height = 60;
    keyAt5 = "real5";
    flushSync();

    expect(mounted.adapter.totalSize).toBe(9 * 20 + 60);

    detachRow();
    keyAt5 = "s:5";
    flushSync();

    expect(mounted.adapter.totalSize).toBe(9 * 20 + 20);

    keyAt5 = "real5";
    flushSync();

    expect(mounted.adapter.totalSize).toBe(9 * 20 + 60);
    mounted.dispose();
  });
});

describe("NotifyBridge", () => {
  test("sync notifications flush pending effects synchronously; guarded ones only bump", () => {
    const bridge = new NotifyBridge();
    const runs = { count: 0 };
    const dispose = $effect.root(() => {
      $effect(() => {
        bridge.subscribe();
        runs.count += 1;
      });
    });
    flushSync();

    expect(runs.count).toBe(1);

    bridge.notify(true);

    expect(runs.count).toBe(2);

    bridge.guard(() => bridge.notify(true));

    expect(runs.count).toBe(2);

    flushSync();

    expect(runs.count).toBe(3);
    dispose();
  });

  test("deferred mutations log and rethrow without starving later jobs", () => {
    const jobs: Array<() => void> = [];
    const originalQueueMicrotask = globalThis.queueMicrotask;
    globalThis.queueMicrotask = (job) => {
      jobs.push(job as () => void);
    };

    try {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const bridge = new NotifyBridge();
      const ran: string[] = [];
      bridge.defer(() => {
        throw new Error("boom");
      });
      bridge.defer(() => {
        ran.push("second");
      });

      expect(() => jobs[0]?.()).toThrow("boom");
      expect(errorSpy).toHaveBeenCalledOnce();

      jobs[1]?.();

      expect(ran).toEqual(["second"]);
    } finally {
      globalThis.queueMicrotask = originalQueueMicrotask;
    }
  });
});
