import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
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
  test.each([null, undefined])("skips capture when currentEntry is %s", (currentEntry) => {
    const updateCurrentEntry = vi.fn(() => {
      throw new DOMException("The object is in an invalid state.", "InvalidStateError");
    });
    Object.assign(globalThis, { navigation: { currentEntry, updateCurrentEntry } });
    const { anchor, scroller, dispose } = mountAnchor();

    try {
      expect(() => anchor.capture()).not.toThrow();
      scroller.element.dispatchEvent(new Event("scrollend"));
      window.dispatchEvent(new Event("pagehide"));

      expect(updateCurrentEntry).not.toHaveBeenCalled();
      expect(anchor.readSeed()).toBeNull();
    } finally {
      dispose();
    }
  });

  test("skips capture without the Navigation API", () => {
    const { anchor, scroller, dispose } = mountAnchor();

    try {
      expect(() => anchor.capture()).not.toThrow();
      scroller.element.dispatchEvent(new Event("scrollend"));
      window.dispatchEvent(new Event("pagehide"));

      expect(anchor.readSeed()).toBeNull();
    } finally {
      dispose();
    }
  });

  test("skips pagehide capture after the navigation entry becomes unavailable", () => {
    const holder = installNavigation({ other: "kept" });
    const { anchor, scroller, dispose } = mountAnchor();

    try {
      scroller.element.dispatchEvent(new Event("scrollend"));
      const savedState = holder.state;
      Object.assign(globalThis.navigation, { currentEntry: null });
      const update = vi
        .spyOn(globalThis.navigation, "updateCurrentEntry")
        .mockImplementation(() => {
          throw new DOMException("The object is in an invalid state.", "InvalidStateError");
        });

      window.dispatchEvent(new Event("pagehide"));

      expect(update).not.toHaveBeenCalled();
      expect(holder.state).toBe(savedState);
      expect(anchor.readSeed()).toBeNull();
    } finally {
      dispose();
    }
  });

  test("captures on pagehide and restores the saved anchor after remount", () => {
    const holder = installNavigation({ other: "kept" });
    const mounted = mountAnchor();
    window.dispatchEvent(new Event("pagehide"));
    mounted.dispose();

    const restored = mountAnchor();
    expect(restored.anchor.readSeed()).toEqual(storedSeed(holder));
    expect(restored.anchor.readSeed()?.anchorStartRow).toEqual({ id: "r7" });
    expect((holder.state as Record<string, unknown>).other).toBe("kept");
    restored.dispose();
  });

  test("captures when an available entry has no saved state", () => {
    const holder = installNavigation();
    holder.state = undefined;
    const { anchor, dispose } = mountAnchor();

    anchor.capture();

    expect(storedSeed(holder)?.anchorKey).toBe("r7");
    dispose();
  });

  test("removes capture listeners on teardown", () => {
    const holder = installNavigation();
    const { scroller, dispose } = mountAnchor();
    dispose();

    scroller.element.dispatchEvent(new Event("scrollend"));
    window.dispatchEvent(new Event("pagehide"));

    expect(storedSeed(holder)).toBeUndefined();
  });

  test("propagates unexpected capture failures", () => {
    installNavigation();
    const failure = new Error("unexpected update failure");
    vi.spyOn(globalThis.navigation, "updateCurrentEntry").mockImplementation(() => {
      throw failure;
    });
    const { anchor, dispose } = mountAnchor();

    try {
      expect(() => anchor.capture()).toThrow(failure);
    } finally {
      dispose();
    }
  });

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
