import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  SIDEBAR_WIDTH_DEFAULT_PX,
  SIDEBAR_WIDTH_MAX_PX,
  SIDEBAR_WIDTH_MIN_PX,
} from "$lib/preferences/sidebarLayout";
import {
  sidebarSectionOrderStorageKey,
  sidebarWidthStorageKey,
  useSidebarLayout,
} from "$lib/preferences/sidebarLayout.svelte";
import { SIDEBAR_SECTION_KEYS } from "$lib/preferences/types";

const replayWrites = () => {
  vi.mocked(localStorage.getItem).mockImplementation(
    (key) =>
      [...vi.mocked(localStorage.setItem).mock.calls]
        .reverse()
        .find(([storedKey]) => storedKey === key)?.[1] ?? null,
  );
};

beforeEach(() => {
  vi.clearAllMocks();
  replayWrites();
});

describe("useSidebarLayout order", () => {
  it("starts from the default order and keeps a saved order per user", () => {
    const store = useSidebarLayout();

    store.bindUser("user_order");
    expect(store.order).toEqual(SIDEBAR_SECTION_KEYS);

    store.setOrder(["people", "favourites", "circles", "external", "agents"]);

    expect(store.order[0]).toBe("people");
    expect(localStorage.setItem).toHaveBeenCalledWith(
      sidebarSectionOrderStorageKey("user_order"),
      JSON.stringify(["people", "favourites", "circles", "external", "agents"]),
    );

    store.bindUser("user_other");

    expect(store.order).toEqual(SIDEBAR_SECTION_KEYS);
  });

  it("slots sections missing from a stored order into their default place", () => {
    localStorage.setItem(
      sidebarSectionOrderStorageKey("user_partial"),
      JSON.stringify(["people", "circles"]),
    );

    const store = useSidebarLayout();

    store.bindUser("user_partial");

    expect(store.order).toEqual(["favourites", "people", "circles", "external", "agents"]);
  });
});

describe("useSidebarLayout width", () => {
  it("previews a width without saving it until the gesture commits", () => {
    const store = useSidebarLayout();

    store.bindUser("user_width");
    store.previewWidth(321.6);

    expect(store.displayWidth).toBe(322);
    expect(store.width).toBe(SIDEBAR_WIDTH_DEFAULT_PX);
    expect(store.commitWidth()).toBe(322);
    expect(store.width).toBe(322);
    expect(store.commitWidth()).toBeNull();
    expect(localStorage.setItem).toHaveBeenCalledWith(sidebarWidthStorageKey("user_width"), "322");
  });

  it("clamps stored widths and resets to the default", () => {
    localStorage.setItem(sidebarWidthStorageKey("user_wide"), "900");

    const store = useSidebarLayout();

    store.bindUser("user_wide");

    expect(store.width).toBe(SIDEBAR_WIDTH_MAX_PX);

    store.previewWidth(10);

    expect(store.displayWidth).toBe(SIDEBAR_WIDTH_MIN_PX);
    expect(store.resetWidth()).toBe(SIDEBAR_WIDTH_DEFAULT_PX);
    expect(store.displayWidth).toBe(SIDEBAR_WIDTH_DEFAULT_PX);
  });

  it("ignores stored values that are not numbers", () => {
    localStorage.setItem(sidebarWidthStorageKey("user_broken_width"), JSON.stringify("wide"));

    const store = useSidebarLayout();

    store.bindUser("user_broken_width");

    expect(store.width).toBe(SIDEBAR_WIDTH_DEFAULT_PX);
  });
});
