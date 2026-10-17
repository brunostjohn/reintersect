/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { FollowUpSource } from "./followUps";
import { followUpKindFor, followUpsByMessage, isJoinedCircleMember } from "./followUps";

const NOW = Date.parse("2026-10-09T12:00:00.000Z");

const source = (overrides: Partial<FollowUpSource>): FollowUpSource => ({
  id: "fu-1",
  kind: "noReplyBy",
  dueAt: NOW + 60_000,
  status: "pending",
  dmMessageId: "dm-1",
  chatMessageId: null,
  teamId: null,
  ...overrides,
});

describe("followUpsByMessage", () => {
  it("keys pending reminders by their DM message", () => {
    const lookup = followUpsByMessage({
      rows: [source({}), source({ id: "fu-2", dmMessageId: "dm-2", kind: "remindMe" })],
      key: "dmMessageId",
    });

    expect(lookup.get("dm-1")).toStrictEqual({
      id: "fu-1",
      messageId: "dm-1",
      kind: "noReplyBy",
      dueAt: NOW + 60_000,
    });
    expect(lookup.get("dm-2")?.kind).toBe("remindMe");
  });

  it("leaves out a reminder that already fired", () => {
    const lookup = followUpsByMessage({
      rows: [source({ status: "fired" })],
      key: "dmMessageId",
    });

    expect(lookup.size).toBe(0);
  });

  it("keeps only the circle's own reminders in circle chat", () => {
    const lookup = followUpsByMessage({
      rows: [
        source({ id: "fu-1", dmMessageId: null, chatMessageId: "comment-1", teamId: "team-1" }),
        source({ id: "fu-2", dmMessageId: null, chatMessageId: "comment-2", teamId: "team-2" }),
        source({ id: "fu-3" }),
      ],
      key: "chatMessageId",
      teamId: "team-1",
    });

    expect([...lookup.keys()]).toStrictEqual(["comment-1"]);
  });
});

describe("followUpKindFor", () => {
  it("waits for a reply on your own message and reminds you about anyone else's", () => {
    expect(followUpKindFor({ ownMessage: true, noteToSelf: false })).toBe("noReplyBy");
    expect(followUpKindFor({ ownMessage: false, noteToSelf: false })).toBe("remindMe");
  });

  it("only reminds you in a note to yourself, which never gets a reply", () => {
    expect(followUpKindFor({ ownMessage: true, noteToSelf: true })).toBe("remindMe");
  });
});

describe("isJoinedCircleMember", () => {
  it("offers reminders to someone who has joined the circle", () => {
    expect(isJoinedCircleMember({ disabled: false, joinedAt: NOW })).toBe(true);
  });

  it("holds them back from someone peeking, removed, or not in the circle at all", () => {
    expect(isJoinedCircleMember({ disabled: false, joinedAt: null })).toBe(false);
    expect(isJoinedCircleMember({ disabled: true, joinedAt: NOW })).toBe(false);
    expect(isJoinedCircleMember(undefined)).toBe(false);
    expect(isJoinedCircleMember(null)).toBe(false);
  });
});
