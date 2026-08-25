import { describe, expect, it } from "vitest";
import { CIRCLE_FEED_PAGE_SIZE, getInitialCircleFeedQuery } from "#queries/index";

describe("getInitialCircleFeedQuery", () => {
  it("includes the activity baseline in the canonical first-page arguments", () => {
    expect(
      getInitialCircleFeedQuery({
        afterActivityId: "activity-1",
        teamId: "team-1",
      }).args,
    ).toEqual({
      afterActivityId: "activity-1",
      dir: "backward",
      limit: CIRCLE_FEED_PAGE_SIZE,
      sort: "activity",
      start: null,
      teamId: "team-1",
    });
  });
});
