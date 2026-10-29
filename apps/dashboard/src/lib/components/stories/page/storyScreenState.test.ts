import { describe, expect, it } from "vitest";
import { StoryCollabState } from "$lib/stories/collab/storyCollabState";
import { storyCollabNotice } from "./storyScreenState";

const ROOM = "story/story-1/v/sig@1";

describe("storyCollabNotice", () => {
  it("says editing is paused while the editor refreshes into a new room", () => {
    expect(storyCollabNotice(StoryCollabState.Refreshing({ room: ROOM, retried: false }))).toBe(
      "trying",
    );
    expect(storyCollabNotice(StoryCollabState.Refreshing({ room: null, retried: false }))).toBe(
      "trying",
    );
  });

  it("stays quiet while live, revoked, reloading or unavailable", () => {
    expect(storyCollabNotice(StoryCollabState.Live({ room: ROOM }))).toBe("none");
    expect(storyCollabNotice(StoryCollabState.Revoked())).toBe("none");
    expect(storyCollabNotice(StoryCollabState.Reloading())).toBe("none");
    expect(storyCollabNotice(StoryCollabState.Unavailable())).toBe("none");
  });
});
