import type { MetInCallSource, MetInMemoSource } from "./types";
import { describe, expect, it } from "vitest";
import { personEncounters } from "./personEncounters";

const VIEWER = "member-bruno";

const AT = Date.UTC(2026, 9, 22);

const DAY = 86_400_000;

const circleCall: MetInCallSource = {
  id: "call-renewal",
  title: null,
  postId: "post-renewal",
  dmMemberAId: null,
  dmMemberBId: null,
  startedAt: AT - DAY,
  createdAt: AT - 2 * DAY,
  team: { slug: "launch" },
  post: { title: null, aiGeneratedTitle: "Acme renewal" },
};

const dmCall: MetInCallSource = {
  id: "call-dm",
  title: "Pricing check-in",
  postId: null,
  dmMemberAId: VIEWER,
  dmMemberBId: "member-priya",
  startedAt: null,
  createdAt: AT - 3 * DAY,
  team: undefined,
  post: undefined,
};

const circleMemo: MetInMemoSource = {
  id: "memo-floor",
  createdAt: AT,
  summary: { headline: "Hold the Acme floor at $40 a seat" },
  commentId: "comment-floor",
  team: { slug: "launch" },
  memberChatMessage: undefined,
};

const dmMemo: MetInMemoSource = {
  id: "memo-dm",
  createdAt: AT - 4 * DAY,
  summary: null,
  commentId: null,
  team: undefined,
  memberChatMessage: { id: "dm-1", fromMemberId: "member-priya", toMemberId: VIEWER },
};

describe("personEncounters", () => {
  it("is empty until the person row arrives", () => {
    expect(personEncounters({ row: undefined, viewerId: VIEWER })).toEqual([]);
  });

  it("lists meetings and memos once each, newest first, with their links", () => {
    const encounters = personEncounters({
      row: {
        callParticipants: [{ call: dmCall }, { call: circleCall }, { call: circleCall }],
        memoSpeakers: [{ memo: dmMemo }, { memo: circleMemo }, { memo: undefined }],
      },
      viewerId: VIEWER,
    });

    expect(
      encounters.map(({ key, kind, title, at, href }) => [key, kind, title, at, href]),
    ).toEqual([
      [
        "memo:memo-floor",
        "memo",
        "Hold the Acme floor at $40 a seat",
        AT,
        "/circles/launch#chat-comment-floor",
      ],
      [
        "meeting:call-renewal",
        "meeting",
        "Acme renewal",
        AT - DAY,
        "/circles/launch/conversation/post-renewal/call/call-renewal/summary",
      ],
      [
        "meeting:call-dm",
        "meeting",
        "Pricing check-in",
        AT - 3 * DAY,
        "/people/member-priya/call/call-dm/summary",
      ],
      ["memo:memo-dm", "memo", null, AT - 4 * DAY, "/people/member-priya#message-dm-1"],
    ]);
  });
});
