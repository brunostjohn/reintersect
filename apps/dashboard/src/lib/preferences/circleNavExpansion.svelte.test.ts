import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCircleNavExpansion } from "$lib/preferences/circleNavExpansion.svelte";

const users = { next: 0 };

beforeEach(() => {
  vi.clearAllMocks();
  users.next += 1;
  useCircleNavExpansion().bindUser(`user-${users.next}`);
});

describe("useCircleNavExpansion", () => {
  it("opens the circle you are in and nothing else", () => {
    const store = useCircleNavExpansion();

    store.follow("team_active", true);

    expect(store).toBe(useCircleNavExpansion());
    expect(store.isExpanded("team_active", true)).toBe(true);
    expect(store.isExpanded("team_other", false)).toBe(false);
  });

  it("holds a circle opened with the chevron and keeps it out of storage", () => {
    const store = useCircleNavExpansion();

    store.follow("team_active", true);
    store.setExpanded("team_other", true);
    store.setExpanded("team_active", false);

    expect(store.isExpanded("team_other", false)).toBe(true);
    expect(store.isExpanded("team_active", true)).toBe(false);
    expect(localStorage.setItem).not.toHaveBeenCalled();
  });

  it("drops every hold when another member signs in", () => {
    const store = useCircleNavExpansion();

    store.follow("team_active", true);
    store.setExpanded("team_other", true);
    store.bindUser("user-someone-else");

    expect(store.isExpanded("team_other", false)).toBe(false);
    expect(store.isExpanded("team_active", true)).toBe(true);
  });

  it("keeps holds when the same member is bound again", () => {
    const store = useCircleNavExpansion();

    store.setExpanded("team_other", true);
    store.bindUser(`user-${users.next}`);

    expect(store.isExpanded("team_other", false)).toBe(true);
  });
});
