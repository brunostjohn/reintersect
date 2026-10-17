import { flushSync } from "svelte";
import { afterEach, expect, test, vi } from "vitest";
import { createCircleActivityVisit } from "$lib/stores/circleActivityVisit.svelte";
import { readStateFixture, teamHeadFixture } from "$lib/story/turnStateFixtures";
import { useCircleActivityVisit } from "./useCircleActivityVisit.svelte";

const mocks = vi.hoisted(() => ({
  memberQuery: { current: undefined as unknown },
  mutate: vi.fn(),
  startup: undefined as { pending: boolean } | undefined,
  visit: undefined as ReturnType<typeof createCircleActivityVisit> | undefined,
}));

vi.mock("$lib/stores/appStartup.svelte", () => ({ useAppStartup: () => mocks.startup }));

vi.mock("$lib/components/zero", () => ({
  useZero: () => ({ mutate: mocks.mutate }),
  useZeroQuery: () => mocks.memberQuery,
}));

vi.mock("$lib/stores/circleActivityVisit.svelte", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$lib/stores/circleActivityVisit.svelte")>()),
  useCircleActivityVisitContext: () => mocks.visit,
}));

afterEach(() => {
  vi.clearAllMocks();
  mocks.startup = undefined;
});

test.each([null, "activity-1"])(
  "freezes baseline %s before advancing even when no row reads the label",
  (lastSeenActivityId) => {
    const visit = createCircleActivityVisit();
    mocks.visit = visit;
    const member = $state({
      teamId: "team-1",
      ...readStateFixture({ id: "team-member-1", lastSeenActivityId }),
    });
    mocks.memberQuery = { current: member };
    mocks.mutate.mockImplementation(() => {
      member.readState.lastSeenActivityId = "activity-2";
      return { server: Promise.resolve({ type: "success" }) };
    });
    const circle = {
      id: "team-1",
      slug: "friends",
      ...teamHeadFixture({ id: "team-1", latestActivityId: "activity-2" }),
    };
    const holder: { current?: ReturnType<typeof useCircleActivityVisit> } = {};
    const cleanup = $effect.root(() => {
      holder.current = useCircleActivityVisit(() => circle);
    });
    flushSync();

    expect(mocks.mutate).toHaveBeenCalledOnce();
    expect(member.readState.lastSeenActivityId).toBe("activity-2");
    expect(holder.current?.lastLookActivityId).toBe(lastSeenActivityId);
    cleanup();
  },
);

test("freezes the baseline but acknowledges activity only after startup reveals", () => {
  const startup = $state({ pending: true });
  const visit = createCircleActivityVisit();
  mocks.startup = startup;
  mocks.visit = visit;
  mocks.memberQuery = {
    current: {
      teamId: "team-1",
      ...readStateFixture({ id: "team-member-1", lastSeenActivityId: "activity-1" }),
    },
  };
  mocks.mutate.mockReturnValue({ server: Promise.resolve({ type: "success" }) });
  const holder: { current?: ReturnType<typeof useCircleActivityVisit> } = {};
  const cleanup = $effect.root(() => {
    holder.current = useCircleActivityVisit(() => ({
      id: "team-1",
      slug: "friends",
      ...teamHeadFixture({ id: "team-1", latestActivityId: "activity-2" }),
    }));
  });
  flushSync();
  expect(holder.current?.lastLookActivityId).toBe("activity-1");
  expect(mocks.mutate).not.toHaveBeenCalled();
  startup.pending = false;
  flushSync();
  expect(mocks.mutate).toHaveBeenCalledOnce();
  expect(holder.current?.lastLookActivityId).toBe("activity-1");
  cleanup();
});
