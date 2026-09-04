import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  SIDEBAR_SECTIONS_STORAGE_PREFIX,
  sidebarSectionsStorageKey,
  useSidebarSections,
} from "$lib/preferences/sidebarSections.svelte";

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

describe("sidebarSectionsStorageKey", () => {
  it("scopes the key to the user so a shared browser keeps layouts apart", () => {
    expect(sidebarSectionsStorageKey("user_abc")).toBe(
      `${SIDEBAR_SECTIONS_STORAGE_PREFIX}::user_abc`,
    );
  });
});

describe("useSidebarSections", () => {
  it("hands every caller the same store and starts with every section open", () => {
    const store = useSidebarSections();

    expect(store).toBe(useSidebarSections());
    expect(store.isCollapsed("circles")).toBe(false);
    expect(store.isCollapsed("favourites")).toBe(false);
  });

  it("persists a collapsed section for the bound user only", () => {
    const store = useSidebarSections();

    store.bindUser("user_abc");
    store.setCollapsed("circles", true);

    expect(store.isCollapsed("circles")).toBe(true);
    expect(store.isCollapsed("people")).toBe(false);
    expect(localStorage.setItem).toHaveBeenCalledWith(
      sidebarSectionsStorageKey("user_abc"),
      JSON.stringify({ circles: true }),
    );

    store.bindUser("user_xyz");

    expect(store.isCollapsed("circles")).toBe(false);
  });

  it("ignores stored values that do not match the schema", () => {
    vi.mocked(localStorage.getItem).mockReturnValue(JSON.stringify({ circles: "yes" }));

    const store = useSidebarSections();

    store.bindUser("user_broken");

    expect(store.isCollapsed("circles")).toBe(false);
  });
});
