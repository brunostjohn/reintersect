import type { EvidenceDraft, MessageCandidate } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, DateTime, Duration, Order } from "effect";
import { evidenceSpeaker } from "#stories/voice/testFixtures";
import {
  keepNewestPerSource,
  keyEvidence,
  rankMessages,
  STORY_EVIDENCE_MESSAGE_CAP,
} from "./rank.ts";

const BASE = Date.parse("2026-10-20T09:00:00.000Z");

const HOUR = Duration.toMillis(Duration.hours(1));

const draft = (
  id: string,
  atMs: number,
  overrides: Partial<EvidenceDraft> = {},
): EvidenceDraft => ({
  id,
  kind: "message",
  provenance: { kind: "reply", ref: id, quote: null },
  gate: null,
  at: DateTime.unsafeMake(atMs),
  authorMemberId: "member_a",
  sourceKey: "conv:post_1",
  excerpt: `Message ${id}.`,
  phase: null,
  ...overrides,
});

interface CandidateOptions {
  readonly replyCount?: number;
  readonly reactionCount?: number;
  readonly authorMemberId?: string;
}

const candidate = (
  index: number,
  { replyCount = 0, reactionCount = 0, authorMemberId = "member_a" }: CandidateOptions = {},
): MessageCandidate => ({
  postId: "post_1",
  messageId: `m${index}`,
  replyCount,
  reactionCount,
  draft: draft(`message:m${index}`, BASE - index * HOUR, { authorMemberId }),
});

const plain = (count: number) => Array.makeBy(count, (index) => candidate(index));

const ids = (drafts: ReadonlyArray<EvidenceDraft>) => Array.map(drafts, ({ id }) => id);

const OLDEST = STORY_EVIDENCE_MESSAGE_CAP;

const withOldest = (options: CandidateOptions) =>
  Array.append(plain(STORY_EVIDENCE_MESSAGE_CAP), candidate(OLDEST, options));

describe("rankMessages", () => {
  it("caps messages and keeps the newest when nothing stands out", () => {
    const ranked = rankMessages({ messages: plain(70), moments: [], waitingOn: [] });

    expect(ids(ranked)).toStrictEqual(
      Array.makeBy(STORY_EVIDENCE_MESSAGE_CAP, (index) => `message:m${index}`),
    );
  });

  it("lets replies and reactions lift an older message over newer plain ones", () => {
    const ranked = ids(
      rankMessages({
        messages: withOldest({ replyCount: 5, reactionCount: 5 }),
        moments: [],
        waitingOn: [],
      }),
    );

    expect(ranked).toHaveLength(STORY_EVIDENCE_MESSAGE_CAP);
    expect(ranked).toContain(`message:m${OLDEST}`);
    expect(ranked).not.toContain(`message:m${OLDEST - 1}`);
  });

  it("boosts a message next to a status change or Decision in the same conversation", () => {
    const at = DateTime.unsafeMake(BASE - OLDEST * HOUR);
    const near = rankMessages({
      messages: withOldest({}),
      moments: [{ postId: "post_1", at, messageIds: [] }],
      waitingOn: [],
    });
    const elsewhere = rankMessages({
      messages: withOldest({}),
      moments: [{ postId: "post_2", at, messageIds: [] }],
      waitingOn: [],
    });

    expect(ids(near)).toContain(`message:m${OLDEST}`);
    expect(ids(elsewhere)).not.toContain(`message:m${OLDEST}`);
  });

  it("boosts a message a status change cites even when it's far away in time", () => {
    const ranked = rankMessages({
      messages: withOldest({}),
      moments: [{ postId: "post_1", at: DateTime.unsafeMake(BASE), messageIds: [`m${OLDEST}`] }],
      waitingOn: [],
    });

    expect(ids(ranked)).toContain(`message:m${OLDEST}`);
  });

  it("boosts a message from someone the conversation is waiting on", () => {
    const messages = withOldest({ authorMemberId: "member_waiting" });
    const waited = rankMessages({
      messages,
      moments: [],
      waitingOn: [{ postId: "post_1", memberId: "member_waiting" }],
    });
    const waitedElsewhere = rankMessages({
      messages,
      moments: [],
      waitingOn: [{ postId: "post_2", memberId: "member_waiting" }],
    });

    expect(ids(waited)).toContain(`message:m${OLDEST}`);
    expect(ids(waitedElsewhere)).not.toContain(`message:m${OLDEST}`);
  });
});

describe("keyEvidence", () => {
  const newest = draft("statusChange:1", BASE + HOUR, { kind: "statusChange", phase: "doing" });
  const decision = draft("decision:1", BASE, { kind: "decision" });
  const second = draft("message:2", BASE);
  const first = draft("message:1", BASE);

  it("keys entries newest first, then by kind and id", () => {
    const entries = keyEvidence([decision, second, newest, first]);

    expect(Array.map(entries, ({ key, kind, excerpt }) => ({ key, kind, excerpt }))).toStrictEqual([
      { key: "e1", kind: "statusChange", excerpt: newest.excerpt },
      { key: "e2", kind: "message", excerpt: first.excerpt },
      { key: "e3", kind: "message", excerpt: second.excerpt },
      { key: "e4", kind: "decision", excerpt: decision.excerpt },
    ]);
    expect(entries[0]).toStrictEqual({
      key: "e1",
      kind: "statusChange",
      provenance: newest.provenance,
      gate: null,
      at: newest.at,
      authorMemberId: "member_a",
      sourceKey: "conv:post_1",
      excerpt: newest.excerpt,
      phase: "doing",
    });
  });

  it("keeps the speakers a draft credits so the speaker check sees them", () => {
    const speakers = [evidenceSpeaker("Fabia", { credit: "probable", personId: "person_fabia" })];
    const credited = draft("callSegment:1", BASE, { kind: "callSegment", speakers });

    expect(Array.map(keyEvidence([credited, first]), (entry) => entry.speakers)).toStrictEqual([
      undefined,
      speakers,
    ]);
  });

  it("gives the same keys whatever order the drafts arrive in and drops repeats", () => {
    expect(keyEvidence([first, decision, newest, second, decision])).toStrictEqual(
      keyEvidence([newest, second, first, decision]),
    );
  });
});

describe("keepNewestPerSource", () => {
  it("keeps the newest drafts of each source up to the limit", () => {
    const kept = keepNewestPerSource(
      [
        draft("decision:a1", BASE, { sourceKey: "conv:a" }),
        draft("decision:a2", BASE + HOUR, { sourceKey: "conv:a" }),
        draft("decision:a3", BASE + 2 * HOUR, { sourceKey: "conv:a" }),
        draft("decision:b1", BASE, { sourceKey: "conv:b" }),
      ],
      2,
    );

    expect(Array.sort(ids(kept), Order.string)).toStrictEqual([
      "decision:a2",
      "decision:a3",
      "decision:b1",
    ]);
  });
});
