import { flushSync } from "svelte";
import { describe, expect, it } from "vitest";
import { createCircleActivityVisit } from "./circleActivityVisit.svelte";

describe("CircleActivityVisit", () => {
  it("can establish the entry baseline during derived evaluation", () => {
    const visit = createCircleActivityVisit();
    visit.openPost({
      circleSlug: "previous",
      postId: "post-1",
      throughActivityId: "activity-0",
    });

    const result: { current?: { baseline: string | null; opened: boolean } } = {};
    const cleanup = $effect.root(() => {
      const current = $derived({
        opened: visit.hasOpenedActivity("post-1", "activity-0"),
        baseline: visit.baseline({
          circleSlug: "friends",
          persistedActivityId: "activity-1",
          teamId: "team-1",
        }),
      });

      $effect(() => {
        result.current = current;
      });
    });

    expect(() => flushSync()).not.toThrow();
    expect(result.current).toEqual({ baseline: "activity-1", opened: true });

    visit.enterCircle("friends");
    flushSync();
    expect(result.current).toEqual({ baseline: "activity-1", opened: false });
    cleanup();
  });

  it("reactively publishes opened activity", () => {
    const visit = createCircleActivityVisit();
    const result: { current?: boolean } = {};
    const cleanup = $effect.root(() => {
      const opened = $derived(visit.hasOpenedActivity("post-1", "activity-1"));

      $effect(() => {
        result.current = opened;
      });
    });

    flushSync();
    expect(result.current).toBe(false);

    visit.openPost({
      circleSlug: "friends",
      postId: "post-1",
      throughActivityId: "activity-1",
    });
    flushSync();

    expect(result.current).toBe(true);
    cleanup();
  });

  it("keeps the entry baseline while revisiting the same circle", () => {
    const visit = createCircleActivityVisit();

    expect(
      visit.baseline({
        circleSlug: "friends",
        persistedActivityId: "activity-1",
        teamId: "team-1",
      }),
    ).toBe("activity-1");
    expect(
      visit.baseline({
        circleSlug: "friends",
        persistedActivityId: "activity-2",
        teamId: "team-1",
      }),
    ).toBe("activity-1");
  });

  it("starts a new visit when switching circles", () => {
    const visit = createCircleActivityVisit();

    visit.baseline({
      circleSlug: "friends",
      persistedActivityId: "activity-1",
      teamId: "team-1",
    });

    expect(
      visit.baseline({
        circleSlug: "all-hands",
        persistedActivityId: "activity-2",
        teamId: "team-2",
      }),
    ).toBe("activity-2");
    expect(
      visit.baseline({
        circleSlug: "friends",
        persistedActivityId: "activity-3",
        teamId: "team-1",
      }),
    ).toBe("activity-3");
  });

  it("starts a new visit after leaving the circle area", () => {
    const visit = createCircleActivityVisit();

    visit.baseline({
      circleSlug: "friends",
      persistedActivityId: "activity-1",
      teamId: "team-1",
    });
    visit.leaveCircleArea();

    expect(
      visit.baseline({
        circleSlug: "friends",
        persistedActivityId: "activity-2",
        teamId: "team-1",
      }),
    ).toBe("activity-2");
  });

  it("remembers opened activity only for the current circle visit", () => {
    const visit = createCircleActivityVisit();

    visit.openPost({
      circleSlug: "friends",
      postId: "post-1",
      throughActivityId: "activity-1",
    });

    expect(visit.hasOpenedActivity("post-1", "activity-1")).toBe(true);
    expect(visit.hasOpenedActivity("post-1", "activity-2")).toBe(false);
    expect(visit.hasOpenedActivity("post-2", "activity-1")).toBe(false);

    visit.enterCircle("friends");
    expect(visit.hasOpenedActivity("post-1", "activity-1")).toBe(true);

    visit.enterCircle("all-hands");
    expect(visit.hasOpenedActivity("post-1", "activity-1")).toBe(false);

    visit.openPost({
      circleSlug: "all-hands",
      postId: "post-2",
      throughActivityId: "activity-2",
    });
    visit.leaveCircleArea();
    expect(visit.hasOpenedActivity("post-2", "activity-2")).toBe(false);
  });
});

it.each([null, "activity-1"])(
  "prefetch inspection preserves the current visit baseline %s",
  (persistedActivityId) => {
    const visit = createCircleActivityVisit();
    visit.baseline({ circleSlug: "friends", teamId: "team-1", persistedActivityId });
    visit.openPost({ circleSlug: "friends", postId: "post", throughActivityId: "activity-1" });
    expect(
      visit.prefetchBaseline({
        circleSlug: "friends",
        teamId: "team-1",
        persistedActivityId: "activity-2",
      }),
    ).toBe(persistedActivityId);
    expect(
      visit.prefetchBaseline({
        circleSlug: "other",
        teamId: "team-2",
        persistedActivityId: "activity-3",
      }),
    ).toBe("activity-3");
    expect(visit.hasOpenedActivity("post", "activity-1")).toBe(true);
    expect(
      visit.baseline({
        circleSlug: "friends",
        teamId: "team-1",
        persistedActivityId: "activity-4",
      }),
    ).toBe(persistedActivityId);
  },
);
