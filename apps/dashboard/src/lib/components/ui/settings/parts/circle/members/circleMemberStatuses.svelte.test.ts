import { flushSync } from "svelte";
import { afterEach, expect, test, vi } from "vitest";
import { presenceFixture } from "$lib/story/turnStateFixtures";
import { useCircleMemberStatuses } from "./circleMemberStatuses.svelte";

const world = vi.hoisted(() => ({
  statuses: undefined as unknown,
  requested: [] as Array<string | undefined>,
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (query: () => { readonly query: { readonly queryName: string } }) => {
    world.requested.push(query().query.queryName);

    return world.statuses;
  },
}));

afterEach(() => {
  world.requested.length = 0;
});

test("reads the workspace statuses query that the presence directory shares", () => {
  const state = $state({
    current: [] as ReadonlyArray<unknown>,
    complete: false,
    incompleteWithData: false,
    error: undefined as unknown,
  });
  world.statuses = state;

  const holder: { statuses?: ReturnType<typeof useCircleMemberStatuses> } = {};
  const cleanup = $effect.root(() => {
    holder.statuses = useCircleMemberStatuses();
  });
  flushSync();

  expect(world.requested).toStrictEqual(["people.memberStatuses"]);
  expect(holder.statuses?.ready).toBe(false);
  expect(holder.statuses?.statusOf("member-kai")).toBeNull();

  state.current = [
    {
      id: "member-kai",
      ...presenceFixture({ id: "member-kai", inCallSince: 1, customStatusEmoji: "🎧" }),
    },
  ];
  state.complete = true;
  flushSync();

  expect(holder.statuses?.ready).toBe(true);
  expect(holder.statuses?.statusOf("member-kai")).toMatchObject({
    customStatusEmoji: "🎧",
    inCallSince: 1,
  });
  cleanup();
});
