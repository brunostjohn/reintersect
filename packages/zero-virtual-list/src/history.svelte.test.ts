import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createScroller } from "#__test__/listHarness.svelte";
import { type AnchorCapture, HistoryAnchor, type HistorySeed } from "./history.svelte";

interface StartRow {
  id: string;
}

const installNavigation = (initial: Record<string, unknown> = {}) => {
  const holder = { state: initial as unknown };
  Object.assign(globalThis, {
    navigation: {
      currentEntry: { getState: () => holder.state },
      updateCurrentEntry: ({ state }: { state: unknown }) => {
        holder.state = state;
      },
    },
  });
  return holder;
};

beforeEach(() => {
  document.body.innerHTML = "";
});

afterEach(() => {
  delete (globalThis as { navigation?: unknown }).navigation;
});

const mountAnchor = (options?: {
  suppressed?: () => boolean;
  anchor?: () => AnchorCapture<StartRow> | null;
}) => {
  const scroller = createScroller();
  const holder: { anchor: HistoryAnchor<StartRow> | null } = { anchor: null };
  const dispose = $effect.root(() => {
    holder.anchor = new HistoryAnchor<StartRow>({
      historyKey: () => "list-a",
      contextHash: () => "ctx-1",
      getScrollElement: () => scroller.element,
      captureAnchor:
        options?.anchor ??
        (() => ({ anchorKey: "r7", anchorStartRow: { id: "r7" }, offsetWithinAnchor: 13 })),
      suppressed: options?.suppressed ?? (() => false),
    });
  });
  flushSync();
  return { scroller, anchor: holder.anchor as HistoryAnchor<StartRow>, dispose };
};

const storedSeed = (holder: { state: unknown }) =>
  (holder.state as Record<string, HistorySeed<StartRow>>)["zvl:list-a"];

describe("HistoryAnchor", () => {
  test("captures the anchor on scrollend and merges navigation state", () => {
    const holder = installNavigation({ other: "kept" });
    const { scroller, dispose } = mountAnchor();

    scroller.element.dispatchEvent(new Event("scrollend"));

    const seed = storedSeed(holder);
    expect(seed?.anchorKey).toBe("r7");
    expect(seed?.offsetWithinAnchor).toBe(13);
    expect(seed?.contextHash).toBe("ctx-1");
    expect((holder.state as Record<string, unknown>).other).toBe("kept");
    dispose();
  });

  test("never writes on teardown and skips while suppressed", () => {
    const holder = installNavigation();
    const { scroller, dispose } = mountAnchor({ suppressed: () => true });

    scroller.element.dispatchEvent(new Event("scrollend"));
    dispose();

    expect(storedSeed(holder)).toBeUndefined();

    const second = installNavigation();
    const mounted = mountAnchor();
    mounted.dispose();

    expect(storedSeed(second)).toBeUndefined();
  });

  test("readSeed validates shape and context hash", () => {
    installNavigation({
      "zvl:list-a": {
        anchorKey: "r3",
        anchorStartRow: { id: "r3" },
        offsetWithinAnchor: 4,
        contextHash: "ctx-1",
        savedAt: 1,
      },
    });
    const { anchor, dispose } = mountAnchor();

    expect(anchor.readSeed()?.anchorKey).toBe("r3");
    dispose();

    installNavigation({
      "zvl:list-a": {
        anchorKey: "r3",
        anchorStartRow: { id: "r3" },
        offsetWithinAnchor: 4,
        contextHash: "ctx-STALE",
        savedAt: 1,
      },
    });
    const stale = mountAnchor();
    expect(stale.anchor.readSeed()).toBeNull();
    stale.dispose();

    installNavigation({ "zvl:list-a": { junk: true } });
    const junk = mountAnchor();
    expect(junk.anchor.readSeed()).toBeNull();
    junk.dispose();
  });

  test("skips capture when there is no anchor to record", () => {
    const holder = installNavigation();
    const { scroller, dispose } = mountAnchor({ anchor: () => null });

    scroller.element.dispatchEvent(new Event("scrollend"));

    expect(storedSeed(holder)).toBeUndefined();
    dispose();
  });
});
