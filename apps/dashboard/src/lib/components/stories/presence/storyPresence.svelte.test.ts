import { describe, expect, it } from "vitest";
import { storyPresence, storyPresenceKey } from "./storyPresence";

const VIEWER = "member-viewer";

const member = (memberId: string, name: string) => ({
  user: { kind: "member", memberId, name, avatarUrl: null, color: "#000" },
});

const agent = (writing: boolean) => ({ user: { kind: "agent", writing } });

describe("storyPresence", () => {
  it("shows each person once however many tabs they have open", () => {
    const entries = storyPresence({
      states: [
        { clientId: 1, ...member("member-grace", "Grace Hopper") },
        { clientId: 2, ...member("member-grace", "Grace Hopper") },
        { clientId: 3, ...member("member-kai", "Kai Tanaka") },
      ],
      viewerId: VIEWER,
    });

    expect(entries.map(storyPresenceKey)).toEqual(["member-grace", "member-kai"]);
  });

  it("leaves the viewer out of their own presence", () => {
    const entries = storyPresence({
      states: [member(VIEWER, "Sam Rivera"), member("member-kai", "Kai Tanaka")],
      viewerId: VIEWER,
    });

    expect(entries.map(storyPresenceKey)).toEqual(["member-kai"]);
  });

  it("puts the agent first while it writes and last while it waits", () => {
    const people = [member("member-grace", "Grace Hopper"), member("member-kai", "Kai Tanaka")];

    expect(
      storyPresence({ states: [...people, agent(true)], viewerId: VIEWER }).map(storyPresenceKey),
    ).toEqual(["agent", "member-grace", "member-kai"]);
    expect(
      storyPresence({ states: [agent(false), ...people], viewerId: VIEWER }).map(storyPresenceKey),
    ).toEqual(["member-grace", "member-kai", "agent"]);
  });

  it("counts several agent cursors as one agent that writes if any of them does", () => {
    const entries = storyPresence({ states: [agent(false), agent(true)], viewerId: VIEWER });

    expect(entries).toEqual([{ kind: "agent", writing: true }]);
  });

  it("ignores awareness states that carry no story user", () => {
    const entries = storyPresence({
      states: [{ clientId: 9 }, { user: { kind: "member", memberId: "" } }, { user: null }],
      viewerId: VIEWER,
    });

    expect(entries).toEqual([]);
  });
});
