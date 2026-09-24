import { flushSync } from "svelte";
import { afterEach, expect, test, vi } from "vitest";
import { createCircleActivityVisit } from "$lib/stores/circleActivityVisit.svelte";
import { useCircleActivityVisit } from "./useCircleActivityVisit.svelte";

const mocks = vi.hoisted(() => ({
  memberQuery: {
    current: undefined as { teamId: string; lastSeenActivityId: string | null } | undefined,
  },
  mutate: vi.fn(),
  visit: undefined as ReturnType<typeof createCircleActivityVisit> | undefined,
}));

vi.mock("$lib/components/zero", () => ({
  useZero: () => ({ mutate: mocks.mutate }),
  useZeroQuery: () => mocks.memberQuery,
}));

vi.mock("$lib/stores/circleActivityVisit.svelte", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$lib/stores/circleActivityVisit.svelte")>()),
  useCircleActivityVisitContext: () => mocks.visit,
}));

afterEach(() => vi.clearAllMocks());

test.each([null, "activity-1"])(
  "freezes baseline %s before advancing even when no row reads the label",
  (lastSeenActivityId) => {
    const visit = createCircleActivityVisit();
    mocks.visit = visit;
    const member = $state({ teamId: "team-1", lastSeenActivityId });
    mocks.memberQuery = { current: member };
    mocks.mutate.mockImplementation(() => {
      member.lastSeenActivityId = "activity-2";
      return { server: Promise.resolve({ type: "success" }) };
    });
    const circle = { id: "team-1", slug: "friends", latestActivityId: "activity-2" };
    const holder: { current?: ReturnType<typeof useCircleActivityVisit> } = {};
    const cleanup = $effect.root(() => {
      holder.current = useCircleActivityVisit(() => circle);
    });
    flushSync();

    expect(mocks.mutate).toHaveBeenCalledOnce();
    expect(member.lastSeenActivityId).toBe("activity-2");
    expect(holder.current?.lastLookActivityId).toBe(lastSeenActivityId);
    cleanup();
  },
);
