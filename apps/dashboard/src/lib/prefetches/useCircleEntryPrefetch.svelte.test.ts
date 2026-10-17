import { decodeUlidTime } from "@reintersect/database/ulid";
import { queries } from "@reintersect/zero";
import { flushSync } from "svelte";
import { beforeEach, expect, test, vi } from "vitest";
import { createCircleActivityVisit } from "$lib/stores/circleActivityVisit.svelte";
import { readStateFixture } from "$lib/story/turnStateFixtures";
import { useCircleEntryPrefetch } from "./useCircleEntryPrefetch.svelte";

const mocks = vi.hoisted(() => ({
  read: vi.fn(),
  prefetch: vi.fn((_options: () => { queries: unknown; ttl: unknown }) => ({})),
  visit: undefined as ReturnType<typeof createCircleActivityVisit> | undefined,
}));

vi.mock("$lib/components/zero", () => ({ useZeroQuery: mocks.read }));
vi.mock("@reintersect/zero-svelte", () => ({ usePrefetch: mocks.prefetch }));
vi.mock("$lib/hooks/useFeatureFlag.svelte", () => ({
  useFeatureFlag: () => ({ flagValue: true }),
}));
vi.mock("$lib/hooks/useMemoryExtrasFeature.svelte", () => ({
  useMemoryExtrasFeature: () => ({ current: true }),
}));
vi.mock("$lib/stores/circleActivityVisit.svelte", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$lib/stores/circleActivityVisit.svelte")>()),
  useCircleActivityVisitContext: () => mocks.visit,
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.visit = createCircleActivityVisit();
});

test.each([null, "01K9JYS1400000000000000000"])(
  "warms header data and the catch-up query using baseline %s without entering the circle",
  (lastSeenActivityId) => {
    const member = $state({
      current: undefined as unknown,
      stale: false,
    });
    const state = $state({ active: true });
    mocks.read.mockReturnValue(member);
    const { visit } = mocks;
    visit?.openPost({ circleSlug: "previous", postId: "post", throughActivityId: "activity" });
    const dispose = $effect.root(() => {
      useCircleEntryPrefetch(() => ({
        target: state.active ? { circleSlug: "next", teamId: "team" } : undefined,
        ttl: "2m",
      }));
    });
    const options = () => mocks.prefetch.mock.calls.map(([get]) => get());
    flushSync();
    expect(options()).toEqual([
      { queries: queries.appStreams.forCircle({ teamId: "team" }), ttl: "2m" },
      { queries: queries.calls.liveForTeam({ teamId: "team" }), ttl: "2m" },
      { queries: undefined, ttl: "2m" },
      { queries: undefined, ttl: "2m" },
    ]);

    member.current = {
      teamId: "team",
      ...readStateFixture({ id: "team-member", lastSeenActivityId }),
    };
    flushSync();
    const expected =
      lastSeenActivityId === null
        ? queries.memories.circleCore({ teamId: "team" })
        : queries.memories.sinceLastLook({
            afterMs: decodeUlidTime(lastSeenActivityId),
            teamId: "team",
          });
    expect(options()[lastSeenActivityId === null ? 2 : 3]).toEqual({
      queries: expected,
      ttl: "2m",
    });
    expect(visit?.hasOpenedActivity("post", "activity")).toBe(true);

    member.stale = true;
    flushSync();
    expect(
      options()
        .slice(2)
        .every(({ queries }) => queries === undefined),
    ).toBe(true);
    state.active = false;
    flushSync();
    expect(options().every(({ queries }) => queries === undefined)).toBe(true);
    dispose();
  },
);

test("preserves a null visit baseline after the persisted watermark advances", () => {
  mocks.visit?.baseline({ circleSlug: "same", teamId: "team", persistedActivityId: null });
  mocks.read.mockReturnValue({
    current: {
      teamId: "team",
      ...readStateFixture({ id: "team-member", lastSeenActivityId: "01K9JYS1400000000000000000" }),
    },
    stale: false,
  });
  const dispose = $effect.root(() => {
    useCircleEntryPrefetch(() => ({ target: { circleSlug: "same", teamId: "team" } }));
  });
  flushSync();
  expect(mocks.prefetch.mock.calls[2]?.[0]().queries).toEqual(
    queries.memories.circleCore({ teamId: "team" }),
  );
  dispose();
});

test("skips the catch-up reads for a chat circle, which never shows the catch-up strip", () => {
  mocks.read.mockReturnValue({
    current: {
      teamId: "team",
      ...readStateFixture({ id: "team-member", lastSeenActivityId: null }),
    },
    stale: false,
  });
  const dispose = $effect.root(() => {
    useCircleEntryPrefetch(() => ({
      target: { circleSlug: "chat", teamId: "team" },
      chat: true,
      ttl: "2m",
    }));
  });
  flushSync();

  expect(mocks.read.mock.calls.map(([getQuery]) => getQuery())).toEqual([undefined]);
  expect(mocks.prefetch.mock.calls.map(([get]) => get())).toEqual([
    { queries: queries.appStreams.forCircle({ teamId: "team" }), ttl: "2m" },
    { queries: queries.calls.liveForTeam({ teamId: "team" }), ttl: "2m" },
    { queries: undefined, ttl: "2m" },
    { queries: undefined, ttl: "2m" },
  ]);
  dispose();
});
