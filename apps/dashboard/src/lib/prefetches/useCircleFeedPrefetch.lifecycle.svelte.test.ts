import type { createCircleActivityVisit } from "$lib/stores/circleActivityVisit.svelte";
import { cleanup, render } from "@testing-library/svelte";
import { flushSync, tick } from "svelte";
import { afterEach, expect, test, vi } from "vitest";
import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
import { readStateFixture } from "$lib/story/turnStateFixtures";
import CircleFeedPrefetchLifecycleHarness from "./CircleFeedPrefetchLifecycleHarness.test.svelte";

type Visit = ReturnType<typeof createCircleActivityVisit>;

interface PreloadRequest {
  query: { queryName: string };
  args: { teamId?: string; limit?: number };
}

const CIRCLE_A = { circleSlug: "circle-a", teamId: "team-a" };
const SESSION = { memberId: "member-me", orgId: "org-1", userId: "user-me" };

afterEach(cleanup);

interface SetupOptions {
  initialBaseline?: string | null;
  publishInitial?: boolean;
}

const setup = async ({
  initialBaseline = "activity-1",
  publishInitial = true,
}: SetupOptions = {}) => {
  const member = $state({
    current: {
      teamId: CIRCLE_A.teamId,
      ...readStateFixture({ id: "team-member-a", lastSeenActivityId: initialBaseline }),
    },
    details: { type: "complete" },
  });
  const preload = vi.fn((request: PreloadRequest) => ({
    request,
    cleanup: vi.fn(),
    complete: Promise.resolve(),
  }));
  const destroyView = vi.fn();
  const materialize = vi.fn(() => member);
  const onVisit = vi.fn((providedVisit: Visit) => {
    providedVisit.baseline({
      ...CIRCLE_A,
      persistedActivityId: member.current.readState.lastSeenActivityId,
    });
    if (publishInitial) providedVisit.enterCircle(CIRCLE_A.circleSlug);
  });
  const view = render(CircleFeedPrefetchLifecycleHarness, {
    props: { onVisit },
    context: new Map([
      [
        ZERO_CONTEXT_KEY,
        {
          clientID: "test",
          context: SESSION,
          current: { preload },
          materialize,
          destroyView,
        },
      ],
    ]),
  });
  await tick();

  const visit = onVisit.mock.calls[0]?.[0];
  if (visit === undefined) throw new Error("Expected the mounted visit provider");

  const feedHandles = () =>
    preload.mock.results
      .map(({ value }) => value)
      .filter(({ request }) => request.query.queryName === "events.circleFeed");
  const activeFeed = () => feedHandles().filter((handle) => handle.cleanup.mock.calls.length === 0);

  return { activeFeed, destroyView, feedHandles, materialize, member, preload, view, visit };
};

test.each([
  { destination: "home", initialBaseline: "activity-1", publishInitial: true },
  { destination: "circle-b", initialBaseline: "activity-1", publishInitial: true },
  { destination: "home", initialBaseline: null, publishInitial: false },
])(
  "preserves a retained preload across A → $destination → A (baseline=$initialBaseline)",
  async ({ destination, initialBaseline, publishInitial }) => {
    const fixture = await setup({ initialBaseline, publishInitial });
    fixture.member.current = {
      teamId: CIRCLE_A.teamId,
      ...readStateFixture({ id: "team-member-a", lastSeenActivityId: "activity-2" }),
    };
    await tick();
    expect(fixture.activeFeed()).toHaveLength(1);
    expect(fixture.activeFeed()[0]?.request.args).not.toHaveProperty("afterActivityId");
    expect(fixture.materialize).not.toHaveBeenCalled();
    const [beforeLeaving] = fixture.activeFeed();

    if (destination === "home") fixture.visit.leaveCircleArea();
    else {
      const destinationBaseline: { current?: string | null } = {};
      const stop = $effect.root(() => {
        const baseline = $derived(
          fixture.visit.baseline({
            circleSlug: destination,
            teamId: "team-b",
            persistedActivityId: "activity-b",
          }),
        );
        $effect(() => {
          destinationBaseline.current = baseline;
        });
      });
      flushSync();
      stop();
      expect(destinationBaseline.current).toBe("activity-b");
      fixture.visit.enterCircle(destination);
    }
    await tick();

    expect(fixture.activeFeed()).toHaveLength(1);
    expect(beforeLeaving?.cleanup).not.toHaveBeenCalled();
    expect(fixture.activeFeed()[0]).toBe(beforeLeaving);
    const [afterLeaving] = fixture.activeFeed();

    expect(fixture.visit.baseline({ ...CIRCLE_A, persistedActivityId: "activity-2" })).toBe(
      "activity-2",
    );
    fixture.visit.enterCircle(CIRCLE_A.circleSlug);
    await tick();
    expect(fixture.activeFeed()).toHaveLength(1);
    expect(fixture.activeFeed()[0]).toBe(afterLeaving);

    fixture.view.unmount();
    await tick();
    expect(fixture.activeFeed()).toHaveLength(0);
    expect(fixture.destroyView).not.toHaveBeenCalled();
    expect(fixture.feedHandles()).toHaveLength(1);
    for (const { value } of fixture.preload.mock.results) {
      expect(value.cleanup).toHaveBeenCalledOnce();
    }
  },
);

test("same-circle navigation preserves the active feed preload", async () => {
  const fixture = await setup();
  const [initialFeed] = fixture.activeFeed();

  fixture.visit.enterCircle(CIRCLE_A.circleSlug);
  fixture.visit.openPost({
    circleSlug: CIRCLE_A.circleSlug,
    postId: "post-1",
    throughActivityId: "activity-1",
  });
  fixture.visit.enterCircle(CIRCLE_A.circleSlug);
  await tick();

  expect(fixture.feedHandles()).toHaveLength(1);
  expect(fixture.activeFeed()[0]).toBe(initialFeed);
  expect(initialFeed?.cleanup).not.toHaveBeenCalled();
});
