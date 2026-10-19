import type { BoardSource } from "$lib/components/circleChat/board/boardColumns";
import { describe, expect, it } from "vitest";
import { boardColumns, boardGroups } from "$lib/components/circleChat/board/boardColumns";
import {
  STORY_THEO,
  STORY_VIEWER_MEMBER_ID,
  storyCard,
} from "$lib/components/circleChat/board/boardStoryFixtures";
import { conversationItems } from "./conversationItems";

const context = { viewerId: STORY_VIEWER_MEMBER_ID, teamSlug: "launch" };

const recent = storyCard({
  id: "recent",
  title: "Recent",
  phase: "discussing",
  people: [STORY_THEO],
  whereStands: null,
  minutes: 1,
  messages: 2,
});
const waiting = storyCard({
  id: "waiting",
  title: "Waiting",
  phase: "waiting",
  people: [STORY_THEO],
  waitingOn: [STORY_THEO],
  whereStands: null,
  minutes: 20,
  messages: 2,
});
const unread: BoardSource = {
  ...recent,
  id: "unread",
  lastMessageAt: recent.lastMessageAt - 60_000,
  post: recent.post && {
    ...recent.post,
    subscribers: [{ hasUnreadActivity: true }],
  },
};

describe("conversationItems", () => {
  it("puts personal unread and waiting items before more recent conversations", () => {
    const items = conversationItems([recent, waiting, unread], context);

    expect(items.map(({ card }) => card.postId)).toEqual(["unread", waiting.id, recent.id]);
    expect(items.map(({ card }) => card.unread)).toEqual([true, false, false]);
  });

  it("keeps waiting important after the scoped subscriber is read", () => {
    const read: BoardSource = {
      ...unread,
      post: unread.post && {
        ...unread.post,
        subscribers: [{ hasUnreadActivity: false }],
      },
    };
    const items = conversationItems([recent, waiting, read], context);

    expect(items.map(({ card }) => card.postId)).toEqual([waiting.id, recent.id, read.id]);
    expect(items.every(({ card }) => card.unread === false)).toBe(true);
  });

  it("keeps the same conversations and importance order in board columns, including Quiet", () => {
    const quiet = { ...recent, id: "quiet", phase: "quiet" as const };
    const items = conversationItems([recent, quiet, unread], context);
    const columns = boardColumns(boardGroups({ items, statuses: [], includeQuiet: true }));

    expect(
      columns.flatMap(({ items: cards }) => cards.map(({ card }) => card.postId)).sort(),
    ).toEqual(items.map(({ card }) => card.postId).sort());
    expect(
      columns.find(({ phase }) => phase === "discussing")?.items.map(({ card }) => card.postId),
    ).toEqual([unread.id, recent.id]);
    expect(
      columns.find(({ phase }) => phase === "quiet")?.items.map(({ card }) => card.postId),
    ).toEqual([quiet.id]);
  });
});
