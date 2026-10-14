import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { circlePaneMemoryKey, readRememberedCirclePane } from "$lib/preferences/circlePaneMemory";
import { CirclePaneMemory } from "$lib/preferences/circlePaneMemory.svelte";

const SCOPE = { userId: "user_kai", orgId: "org_acme" };
const KEY = circlePaneMemoryKey(SCOPE);
const POST = { kind: "conversation", postId: "post-1" } as const;

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ userId: "user_kai", orgId: "org_acme" }),
}));

const live = $state({ teamId: undefined as string | undefined });

const stored = () => JSON.parse(localStorage.getItem(KEY) ?? "null");

const createMemory = () => {
  const created: { memory?: CirclePaneMemory } = {};
  const dispose = $effect.root(() => {
    created.memory = new CirclePaneMemory(() => live.teamId);
  });

  if (!created.memory) throw new Error("circle pane memory was not created");

  return { memory: created.memory, dispose };
};

afterEach(() => {
  localStorage.clear();
  live.teamId = undefined;
});

describe("CirclePaneMemory", () => {
  it("does nothing until the circle is known", () => {
    const { memory, dispose } = createMemory();

    memory.remember(POST);

    expect(memory.ready).toBe(false);
    expect(memory.current).toBeUndefined();
    expect(localStorage.getItem(KEY)).toBeNull();

    dispose();
  });

  it("remembers and forgets the pane for its own circle only", () => {
    localStorage.setItem(KEY, JSON.stringify([{ teamId: "team_b", pane: { kind: "about" } }]));
    live.teamId = "team_a";

    const { memory, dispose } = createMemory();

    memory.remember(POST);
    flushSync();

    expect(memory.current).toEqual(POST);
    expect(stored()).toEqual([
      { teamId: "team_b", pane: { kind: "about" } },
      { teamId: "team_a", pane: POST },
    ]);
    expect(readRememberedCirclePane({ ...SCOPE, teamId: "team_a" })).toEqual(POST);

    memory.forget();
    flushSync();

    expect(memory.current).toBeUndefined();
    expect(stored()).toEqual([{ teamId: "team_b", pane: { kind: "about" } }]);

    dispose();
  });

  it("reads what an earlier visit stored once the circle is known", () => {
    localStorage.setItem(KEY, JSON.stringify([{ teamId: "team_a", pane: POST }]));

    const { memory, dispose } = createMemory();

    expect(memory.current).toBeUndefined();

    live.teamId = "team_a";
    flushSync();

    expect(memory.current).toEqual(POST);

    dispose();
  });

  it("keeps another tab's circles when it writes", () => {
    live.teamId = "team_a";

    const { memory, dispose } = createMemory();

    localStorage.setItem(KEY, JSON.stringify([{ teamId: "team_c", pane: POST }]));
    memory.remember({ kind: "about" });

    expect(stored()).toEqual([
      { teamId: "team_c", pane: POST },
      { teamId: "team_a", pane: { kind: "about" } },
    ]);

    dispose();
  });

  it("ignores a stored value that does not match the schema", () => {
    localStorage.setItem(KEY, JSON.stringify({ team_a: "post-1" }));
    live.teamId = "team_a";

    const { memory, dispose } = createMemory();

    expect(memory.current).toBeUndefined();
    expect(readRememberedCirclePane({ ...SCOPE, teamId: "team_a" })).toBeUndefined();

    dispose();
  });

  it("keeps working when storage throws", () => {
    const getItem = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });

    live.teamId = "team_a";

    const { memory, dispose } = createMemory();

    memory.remember(POST);
    flushSync();

    expect(memory.current).toEqual(POST);

    getItem.mockRestore();
    setItem.mockRestore();
    dispose();
  });
});
