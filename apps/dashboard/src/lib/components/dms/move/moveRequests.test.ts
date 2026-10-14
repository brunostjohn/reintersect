import type { ChatAuthor } from "$lib/components/circleChat/types";
import { describe, expect, it } from "vitest";
import {
  circleLabel,
  formatMoveTime,
  isMoveTarget,
  moveRequestState,
  moveRequestsById,
  requestPreviewLines,
} from "./moveRequests";

const VIEWER = "member-theo";
const PARTNER = "member-kai";
const NOON = new Date(2026, 9, 9, 12, 0).getTime();

const author = (id: string): ChatAuthor => ({
  actorId: id,
  name: id,
  shortName: id,
  isViewer: id === VIEWER,
  identity: {
    kind: "member",
    id,
    name: id,
    subtitle: null,
    avatarId: id,
    user: null,
    href: `/people/${id}`,
  },
});

describe("moveRequestState", () => {
  it.each([
    { status: "pending" as const, partnerMemberId: VIEWER, state: "needsYou" },
    { status: "pending" as const, partnerMemberId: PARTNER, state: "waiting" },
    { status: "approved" as const, partnerMemberId: VIEWER, state: "moved" },
    { status: "approved" as const, partnerMemberId: PARTNER, state: "moved" },
    { status: "declined" as const, partnerMemberId: VIEWER, state: "declined" },
    { status: "declined" as const, partnerMemberId: PARTNER, state: "declined" },
  ])("reads $status asked of $partnerMemberId as $state", ({ status, partnerMemberId, state }) => {
    expect(
      moveRequestState({ status, partnerMemberId }, { viewerId: VIEWER, canAnswer: true }),
    ).toBe(state);
  });

  it("has nothing to answer with when the person asked can't act here", () => {
    const viewer = { viewerId: VIEWER, canAnswer: false };

    expect(moveRequestState({ status: "pending", partnerMemberId: VIEWER }, viewer)).toBe(
      "unanswerable",
    );
    expect(moveRequestState({ status: "pending", partnerMemberId: PARTNER }, viewer)).toBe(
      "waiting",
    );
    expect(moveRequestState({ status: "approved", partnerMemberId: VIEWER }, viewer)).toBe("moved");
    expect(moveRequestState({ status: "declined", partnerMemberId: VIEWER }, viewer)).toBe(
      "declined",
    );
  });
});

describe("requestPreviewLines", () => {
  const people = [author(VIEWER), author(PARTNER)];

  it("keeps the original time and resolves each author", () => {
    const lines = requestPreviewLines(
      [
        { messageId: "m1", authorMemberId: PARTNER, createdAt: NOON, text: "Move the offsite?" },
        { messageId: "m2", authorMemberId: VIEWER, createdAt: NOON + 60_000, text: "Yes" },
      ],
      people,
    );

    expect(lines).toStrictEqual([
      { messageId: "m1", author: people[1], at: NOON, text: "Move the offsite?" },
      { messageId: "m2", author: people[0], at: NOON + 60_000, text: "Yes" },
    ]);
  });

  it("leaves the author out when the preview names someone else", () => {
    const [line] = requestPreviewLines(
      [{ messageId: "m1", authorMemberId: "member-gone", createdAt: NOON, text: "hi" }],
      people,
    );

    expect(line?.author).toBeNull();
  });

  it("reads a preview it can't decode as empty", () => {
    expect(requestPreviewLines(undefined, people)).toStrictEqual([]);
    expect(requestPreviewLines([{ messageId: "m1" }], people)).toStrictEqual([]);
  });
});

describe("moveRequestsById", () => {
  it("indexes the list once for every card", () => {
    const requests = [{ id: "move-1" }, { id: "move-2" }];

    expect(moveRequestsById(requests).get("move-2")).toBe(requests[1]);
  });
});

describe("circleLabel", () => {
  it("puts the circle's emoji in front of its name, bare", () => {
    expect(circleLabel({ name: "Launch", emoji: "🚀" })).toBe("🚀 Launch");
  });

  it("uses the name alone without an emoji", () => {
    expect(circleLabel({ name: "Launch", emoji: null })).toBe("Launch");
    expect(circleLabel({ name: "Launch", emoji: "" })).toBe("Launch");
  });
});

describe("formatMoveTime", () => {
  it("shows the time for today and the date with it before", () => {
    expect(formatMoveTime({ at: new Date(2026, 9, 9, 9, 5).getTime(), now: NOON })).toMatch(
      /^9:05\sAM$/u,
    );
    expect(formatMoveTime({ at: new Date(2026, 9, 7, 14, 2).getTime(), now: NOON })).toMatch(
      /^Oct 7, 2:02\sPM$/u,
    );
  });
});

describe("isMoveTarget", () => {
  it("offers a chat circle", () => {
    expect(isMoveTarget({ kind: "chat", connectPeer: undefined })).toBe(true);
  });

  it("leaves out a circle that is not a chat", () => {
    expect(isMoveTarget({ kind: "posts", connectPeer: undefined })).toBe(false);
  });
});
