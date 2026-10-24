import type { OverlapNote, PairHistory } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { sharedConversationIds } from "@reintersect/zero/mutations";
import { Option } from "effect";
import {
  judgedPairs,
  linkedDirectly,
  noteLink,
  pairBlock,
  pairSharedIds,
  sidesByShared,
} from "./dedupe.ts";
import { OVERLAP_NOW } from "./testFixtures.ts";

const DAY_MS = 24 * 60 * 60_000;

const daysAgo = (days: number) => OVERLAP_NOW - days * DAY_MS;

const QUIET: PairHistory = {
  linked: false,
  dismissedLink: false,
  notes: [],
  sharedActive: false,
  judgedAtMs: [],
  growth: Option.none(),
};

const blockOf = (history: Partial<PairHistory>) =>
  Option.getOrNull(pairBlock({ ...QUIET, ...history }, OVERLAP_NOW));

const SHARED = "sharedaconversationab";

const OTHER_SHARED = "sharedbconversationcd";

const note = (
  fields: Pick<OverlapNote, "postId" | "relatedPostId" | "messageId">,
): OverlapNote => ({
  ...fields,
  atMs: daysAgo(1),
  rejected: false,
});

const OPENER = note({
  postId: SHARED,
  relatedPostId: "post-b",
  messageId: sharedConversationIds(SHARED).openerMessageId,
});

const HOME_POINTER = note({
  postId: "post-a",
  relatedPostId: SHARED,
  messageId: sharedConversationIds(SHARED).pointerMessageIds.home,
});

const NOTES = [
  OPENER,
  HOME_POINTER,
  note({
    postId: "post-b",
    relatedPostId: SHARED,
    messageId: sharedConversationIds(SHARED).pointerMessageIds.other,
  }),
  note({
    postId: "post-a",
    relatedPostId: OTHER_SHARED,
    messageId: sharedConversationIds(OTHER_SHARED).pointerMessageIds.home,
  }),
  note({
    postId: "post-c",
    relatedPostId: OTHER_SHARED,
    messageId: sharedConversationIds(OTHER_SHARED).pointerMessageIds.other,
  }),
];

describe("pairBlock", () => {
  it("lets a pair with no history through", () => {
    expect(blockOf({})).toBeNull();
  });

  it("blocks a pair raised in the last 14 days", () => {
    expect(blockOf({ notes: [{ atMs: daysAgo(13), rejected: false }] })).toBe("recent");
  });

  it("blocks a dismissed or unhelpful overlap note forever, however much both sides grew", () => {
    expect(
      blockOf({
        notes: [{ atMs: daysAgo(120), rejected: true }],
        growth: Option.some({ source: 40, other: 40 }),
      }),
    ).toBe("dismissed");
  });

  it("blocks a pair whose shared conversation already has a person message", () => {
    expect(
      blockOf({
        notes: [{ atMs: daysAgo(30), rejected: false }],
        sharedActive: true,
        growth: Option.some({ source: 9, other: 9 }),
      }),
    ).toBe("shared_active");
  });

  it("blocks a pair the judge looked at in the last 3 days, and only then", () => {
    expect(blockOf({ judgedAtMs: [daysAgo(2)] })).toBe("judged_recently");
    expect(blockOf({ judgedAtMs: [daysAgo(4)] })).toBeNull();
  });

  it("blocks a pair with a dismissed PostLink", () => {
    expect(blockOf({ dismissedLink: true })).toBe("dismissed_link");
  });

  it("blocks two conversations an overlap already linked directly", () => {
    expect(blockOf({ linked: true })).toBe("linked");
  });

  it("raises a pair again after 14 days only when both sides gained 5 or more person messages", () => {
    const stale = { notes: [{ atMs: daysAgo(15), rejected: false }] };

    expect(blockOf(stale)).toBe("quiet");
    expect(blockOf({ ...stale, growth: Option.some({ source: 12, other: 4 }) })).toBe("quiet");
    expect(blockOf({ ...stale, growth: Option.some({ source: 5, other: 5 }) })).toBeNull();
  });
});

describe("overlap note links", () => {
  const sides = sidesByShared(NOTES);

  it("reads the opener as linking the shared conversation to the other side", () => {
    expect(noteLink(OPENER)).toEqual({ shared: SHARED, side: "post-b" });
    expect(noteLink(HOME_POINTER)).toEqual({ shared: SHARED, side: "post-a" });
  });

  it("finds the shared conversation only for the pair it joined", () => {
    expect(pairSharedIds({ sides, sourcePostId: "post-a", otherPostId: "post-b" })).toEqual([
      SHARED,
    ]);
    expect(pairSharedIds({ sides, sourcePostId: "post-b", otherPostId: "post-a" })).toEqual([
      SHARED,
    ]);
    expect(pairSharedIds({ sides, sourcePostId: "post-b", otherPostId: "post-c" })).toEqual([]);
    expect(pairSharedIds({ sides, sourcePostId: "post-a", otherPostId: "post-c" })).toEqual([
      OTHER_SHARED,
    ]);
  });

  it("treats a shared conversation and either of its sides as already linked", () => {
    expect(linkedDirectly({ sides, sourcePostId: SHARED, otherPostId: "post-b" })).toBe(true);
    expect(linkedDirectly({ sides, sourcePostId: "post-a", otherPostId: SHARED })).toBe(true);
    expect(linkedDirectly({ sides, sourcePostId: "post-a", otherPostId: "post-b" })).toBe(false);
  });
});

describe("judgedPairs", () => {
  it("reads each judged pair from a logged pass and skips rows it can't decode", () => {
    const createdAt = new Date(daysAgo(1));

    expect(
      judgedPairs([
        {
          createdAt,
          input: {
            source: { teamId: "circle-a", postId: "post-a" },
            candidates: [{ teamId: "circle-b", postId: "post-b", score: 0.8 }],
            pairs: [
              {
                postId: "post-b",
                teamId: "circle-b",
                score: 0.8,
                result: "different",
                confidence: 0.9,
                threshold: 0.85,
              },
            ],
          },
        },
        { createdAt, input: { verdict: "below" } },
      ]),
    ).toEqual([{ postIds: ["post-a", "post-b"], result: "different", atMs: createdAt.getTime() }]);
  });
});
