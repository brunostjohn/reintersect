import { connectIdentity } from "@reintersect/connect-svelte/connectIdentity";
import { describe, expect, it } from "vitest";
import { circleConnectionMark } from "./circleConnectionMark";
import {
  STORY_DISCONNECTED_CIRCLE,
  STORY_DISCORD_CIRCLE,
  STORY_REINTERSECT_CIRCLE,
  STORY_SLACK_CIRCLE,
} from "./connectStoryFixtures";

const pausedSlackCircle = {
  ...STORY_SLACK_CIRCLE.connectPeer,
  status: "paused",
};

describe("circleConnectionMark", () => {
  it("marks a live connection with the other side's kind", () => {
    expect(
      circleConnectionMark({ connection: connectIdentity(STORY_SLACK_CIRCLE.connectPeer) }),
    ).toEqual({ state: "connected", kind: "slack" });
    expect(
      circleConnectionMark({ connection: connectIdentity(STORY_DISCORD_CIRCLE.connectPeer) }),
    ).toEqual({ state: "connected", kind: "discord" });
    expect(
      circleConnectionMark({ connection: connectIdentity(STORY_REINTERSECT_CIRCLE.connectPeer) }),
    ).toEqual({ state: "connected", kind: "reintersect" });
  });

  it("marks a read-only copy as disconnected before anything else", () => {
    expect(
      circleConnectionMark({
        connection: connectIdentity(STORY_DISCONNECTED_CIRCLE.connectPeer),
        detached: "ended",
      }),
    ).toEqual({ state: "disconnected" });
  });

  it("marks a paused own peer as paused", () => {
    expect(circleConnectionMark({ connection: connectIdentity(pausedSlackCircle) })).toEqual({
      state: "paused",
    });
  });

  it("falls back to the detachment when nothing is connected", () => {
    expect(circleConnectionMark({ connection: undefined, detached: "not_connected" })).toEqual({
      state: "not_connected",
    });
    expect(circleConnectionMark({ connection: undefined, detached: "ended" })).toEqual({
      state: "ended",
    });
    expect(circleConnectionMark({ connection: undefined })).toBeUndefined();
  });

  it("marks an external circle with no known connection with the generic external mark", () => {
    expect(circleConnectionMark({ connection: undefined, external: true })).toEqual({
      state: "external",
    });
    expect(circleConnectionMark({ connection: undefined, external: false })).toBeUndefined();
  });

  it("prefers what is known about the connection over the external flag", () => {
    expect(
      circleConnectionMark({
        connection: connectIdentity(STORY_SLACK_CIRCLE.connectPeer),
        external: true,
      }),
    ).toEqual({ state: "connected", kind: "slack" });
    expect(
      circleConnectionMark({ connection: undefined, detached: "ended", external: true }),
    ).toEqual({ state: "ended" });
  });
});
