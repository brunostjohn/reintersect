import { Duration } from "effect";
import { describe, expect, it } from "vitest";
import { getStoryHistoryMomentsQuery } from "$lib/components/stories/aside/storyHistory";
import { STORY_RUN_BAR_WINDOW } from "$lib/components/stories/document/runBarState";
import { storyActivityFrom } from "$lib/components/stories/live/liveActivity";
import { getStoryLiveSourcesQuery, storyOpenQueries, storyRunsSince } from "./storyOpenQueries";

const NOW = Date.UTC(2026, 9, 25, 14, 37, 21, 450);

const MINUTE_MS = 60_000;

describe("storyRunsSince", () => {
  it("snaps the run window's start down to the minute so a preload and the page share it", () => {
    const since = storyRunsSince(NOW);

    expect(since % MINUTE_MS).toBe(0);
    expect(since).toBeLessThanOrEqual(NOW - Duration.toMillis(STORY_RUN_BAR_WINDOW));
    expect(NOW - Duration.toMillis(STORY_RUN_BAR_WINDOW) - since).toBeLessThan(MINUTE_MS);
    expect(storyRunsSince(NOW + 20_000)).toBe(since);
  });
});

describe("getStoryLiveSourcesQuery", () => {
  it("builds a live block's first page in the page's key order", () => {
    const request = getStoryLiveSourcesQuery({ storyId: "story-1", kind: "decision", pages: 0 });

    expect(JSON.stringify(request.args)).toBe(
      JSON.stringify({
        storyId: "story-1",
        kind: "decision",
        limit: 4,
        dir: "backward",
        start: null,
      }),
    );
  });
});

describe("storyOpenQueries", () => {
  it("preloads every query the story page mounts on first paint", () => {
    const open = storyOpenQueries({ storyId: "story-1", now: NOW });

    expect(Object.keys(open).sort()).toEqual([
      "activity",
      "conversations",
      "decisions",
      "guidance",
      "history",
      "phaseChanges",
      "reactions",
      "runs",
      "settled",
      "story",
    ]);
    expect(open.history).toEqual(getStoryHistoryMomentsQuery("story-1"));
    expect(open.runs.args).toEqual({ storyId: "story-1", since: storyRunsSince(NOW) });
    expect(open.activity.args).toEqual({ storyId: "story-1", from: storyActivityFrom(NOW) });
    expect(open.conversations.args).toMatchObject({ kind: "conversation" });
    expect(open.decisions.args).toMatchObject({ kind: "decision" });
  });

  it("builds the same requests for the same story inside one minute", () => {
    expect(storyOpenQueries({ storyId: "story-1", now: NOW })).toEqual(
      storyOpenQueries({ storyId: "story-1", now: NOW + 5000 }),
    );
  });
});
