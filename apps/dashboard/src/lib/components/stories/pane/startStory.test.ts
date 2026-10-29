import { describe, expect, it } from "vitest";
import { startStoryAudience } from "./startStory";

const PUBLIC_CHAT = { id: "team-launch", visibility: "public", external: false, kind: "chat" };

const PUBLIC_POSTS = { ...PUBLIC_CHAT, kind: "posts" };

describe("startStoryAudience", () => {
  it("starts a workspace story from a public chat circle everyone can read", () => {
    expect(startStoryAudience({ team: PUBLIC_CHAT, peerStatus: undefined })).toEqual({
      _tag: "workspace",
    });
  });

  it("starts a workspace story from a public conversations-only circle", () => {
    expect(startStoryAudience({ team: PUBLIC_POSTS, peerStatus: undefined })).toEqual({
      _tag: "workspace",
    });
  });

  it("keeps a workspace story when a connection has ended", () => {
    expect(startStoryAudience({ team: PUBLIC_CHAT, peerStatus: "disconnected" })).toEqual({
      _tag: "workspace",
    });
  });

  it.each([
    ["a private circle", { ...PUBLIC_CHAT, visibility: "private" }, undefined],
    ["an external circle", { ...PUBLIC_CHAT, external: true }, undefined],
    ["a live connected circle", PUBLIC_CHAT, "active"],
    ["a paused connected circle", PUBLIC_CHAT, "paused"],
  ] as const)("keeps a story from %s to that circle", (_name, team, peerStatus) => {
    expect(startStoryAudience({ team, peerStatus })).toEqual({
      _tag: "circle",
      teamId: "team-launch",
    });
  });
});
