import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useWorkspaceMembersState } from "./workspaceMembersState.svelte";

const { stores } = vi.hoisted(() => ({
  stores: new Map<string, { current: string | null }>(),
}));

vi.mock("nuqs-svelte", () => ({
  parseAsString: {},
  parseAsStringLiteral: () => ({}),
  useQueryState: (key: string) => {
    const store = $state({ current: null as string | null });

    stores.set(key, store);

    return store;
  },
}));
vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ memberId: "member-self" }),
}));
vi.mock("$lib/components/zero", () => ({
  useZeroQuery: () => ({ current: [{ id: "invite-1" }, { id: "invite-2" }] }),
}));

const PAGE = { limit: 50, dir: "backward", start: null } as const;

const withState = (test: (list: ReturnType<typeof useWorkspaceMembersState>) => void) => {
  const cleanup = $effect.root(() => {
    test(useWorkspaceMembersState());
  });

  cleanup();
};

const store = (key: string) => {
  const found = stores.get(key);

  if (!found) throw new Error(`missing ${key} store`);

  return found;
};

afterEach(() => {
  stores.clear();
});

describe("workspace members list state", () => {
  it("pins your own row only in the unfiltered, unsearched view", () => {
    withState((list) => {
      expect(list.pinsSelf).toBe(true);
      expect(list.getMemberPageQuery(PAGE).query).toMatchObject({ args: { excludeSelf: true } });

      list.filter = "admins";
      flushSync();

      expect(list.pinsSelf).toBe(false);
      expect(list.getMemberPageQuery(PAGE).query).toMatchObject({ args: { role: "admins" } });
      expect(list.getMemberPageQuery(PAGE).query).not.toMatchObject({
        args: { excludeSelf: true },
      });
    });
  });

  it("searches on the server once the URL holds the term", () => {
    withState((list) => {
      store("q").current = "ada";
      flushSync();

      expect(list.pinsSelf).toBe(false);
      expect(list.search.term).toBe("ada");
      expect(list.getMemberPageQuery(PAGE).query).toMatchObject({ args: { search: "ada" } });
      expect(list.getInvitePageQuery(PAGE).query).toMatchObject({ args: { search: "ada" } });
      expect(list.listContextParams).toMatchObject({ term: "ada", filter: null });
    });
  });

  it("switches to pending invites and keys history per filter", () => {
    withState((list) => {
      list.filter = "pending";
      flushSync();

      expect(list.pending).toBe(true);
      expect(list.role).toBeUndefined();
      expect(list.pendingInviteCount).toBe(2);
      expect(list.memberHistoryKey).toBe("settings-members-member-self-pending");

      list.showEveryone();
      flushSync();

      expect(store("filter").current).toBeNull();
      expect(list.memberHistoryKey).toBe("settings-members-member-self-all");
    });
  });

  it("bumps the list context on retry so the run reloads", () => {
    withState((list) => {
      const before = list.listContextParams.retryEpoch;

      list.retry();

      expect(list.listContextParams.retryEpoch).toBe(before + 1);
    });
  });
});
