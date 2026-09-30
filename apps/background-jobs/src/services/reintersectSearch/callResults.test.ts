import type { IndexedSearchHit } from "./results";
import { describe, expect, it } from "@effect/vitest";
import { Effect, HashMap, Option } from "effect";
import { vi } from "vitest";
import { INDEXABLE_CALL_WHERE } from "#jobs/meilisearch/callTranscriptDocuments";
import { callIdOfHit, collapseCallHits, makeCallResultHydrator } from "./callResults";

const SUBJECT = { memberId: "member-1", orgId: "org-1", userId: "user-1" };

const circle = {
  description: null,
  emoji: "💳",
  id: "circle-1",
  name: "Payments",
  slug: "payments",
};

const federation = (weightedRankingScore: number) => ({
  indexUid: "calls",
  queriesPosition: 0,
  weightedRankingScore,
});

const turnHit: IndexedSearchHit = {
  id: "callturn_call-1_20",
  kind: "turn",
  callId: "call-1",
  messageId: null,
  segmentSeq: 20,
  speakerName: "Dara Quinn",
  summaryKind: null,
  text: "Then let's try five on Northwind first.",
  title: "Retry budget review",
  _formatted: { text: "try five on Northwind first" },
  _federation: federation(0.9),
};

const agreementHit: IndexedSearchHit = {
  id: "callsum_call-1_agreement_0",
  kind: "summary",
  callId: "call-1",
  messageId: null,
  segmentSeq: 18,
  speakerName: null,
  summaryKind: "agreement",
  text: "Try a cap of five retries with Northwind first.",
  title: "Retry budget review",
  _federation: federation(0.85),
};

const chatHit: IndexedSearchHit = {
  id: "callchat_chat-4_p1",
  kind: "chat",
  callId: "call-1",
  messageId: "chat-4",
  segmentSeq: null,
  speakerName: "Tomasz Wilk",
  summaryKind: null,
  text: "Dead letter queue dashboard is linked here.",
  title: "Retry budget review",
  _federation: federation(0.8),
};

const laterTurnHit: IndexedSearchHit = {
  ...turnHit,
  id: "callturn_call-1_30_p1",
  segmentSeq: 30,
  _formatted: { text: "five retries still covers a two hour outage" },
  _federation: federation(0.75),
};

const summaryHit: IndexedSearchHit = {
  id: "call_call-1",
  kind: "call",
  callId: "call-1",
  messageId: null,
  segmentSeq: null,
  speakerName: null,
  summaryKind: null,
  text: "Agreed to test a cap of five retries.",
  title: "Retry budget review",
  _federation: federation(0.7),
};

const hiddenHit: IndexedSearchHit = {
  ...summaryHit,
  id: "call_call-hidden",
  callId: "call-hidden",
  _federation: federation(0.6),
};

const postHit: IndexedSearchHit = {
  id: "post-1",
  _federation: { indexUid: "posts", queriesPosition: 1, weightedRankingScore: 0.5 },
};

describe("call search hits", () => {
  it("reads the call id from every call document and keeps one hit per call", () => {
    expect(callIdOfHit(turnHit)).toEqual(Option.some("call-1"));
    expect(callIdOfHit(summaryHit)).toEqual(Option.some("call-1"));
    expect(callIdOfHit(postHit)).toEqual(Option.none());
    expect(collapseCallHits([turnHit, postHit, summaryHit])).toEqual([turnHit, postHit]);
  });

  it.effect("re-authorizes calls and opens the recap transcript at the best moment", () => {
    const findMany = vi.fn(() =>
      Effect.succeed([
        {
          id: "call-1",
          postId: "post-9",
          teamId: "circle-1",
          startedAt: new Date("2026-09-28T14:00:00.000Z"),
          createdAt: new Date("2026-09-27T09:00:00.000Z"),
        },
      ]),
    );
    const hydrate = makeCallResultHydrator({ call: { findMany } } as never);

    return hydrate({
      circles: [circle],
      hits: [turnHit, summaryHit, hiddenHit],
      subject: SUBJECT,
    }).pipe(
      Effect.tap((results) =>
        Effect.sync(() => {
          expect(findMany).toHaveBeenCalledWith(
            expect.objectContaining({
              where: expect.objectContaining({
                ...INDEXABLE_CALL_WHERE,
                id: { in: ["call-1", "call-hidden"] },
                organizationId: "org-1",
                teamId: { in: ["circle-1"] },
              }),
            }),
          );
          expect(HashMap.size(results)).toBe(1);
          expect(HashMap.get(results, "call-1")).toEqual(
            Option.some(
              expect.objectContaining({
                kind: "call",
                id: "call-1",
                conversationId: "post-9",
                excerpt: "[s20] Dara Quinn: try five on Northwind first",
                segmentSeq: 20,
                title: "Retry budget review",
                url: expect.stringContaining(
                  "/circles/payments/conversation/post-9/call/call-1/summary?source=citation&pane=transcript&segment=20",
                ),
              }),
            ),
          );
        }),
      ),
    );
  });

  it.effect("groups up to three moments of one call and labels what each one is", () => {
    const findMany = vi.fn(() =>
      Effect.succeed([
        {
          id: "call-1",
          postId: "post-9",
          teamId: "circle-1",
          startedAt: null,
          createdAt: new Date("2026-09-27T09:00:00.000Z"),
        },
      ]),
    );
    const hydrate = makeCallResultHydrator({ call: { findMany } } as never);

    return hydrate({
      circles: [circle],
      hits: [agreementHit, chatHit, summaryHit, laterTurnHit, turnHit],
      subject: SUBJECT,
    }).pipe(
      Effect.tap((results) =>
        Effect.sync(() => {
          const result = HashMap.get(results, "call-1");

          expect(Option.map(result, ({ excerpt }) => excerpt)).toEqual(
            Option.some(
              [
                "[s18] Agreed: Try a cap of five retries with Northwind first.",
                "Chat, Tomasz Wilk: Dead letter queue dashboard is linked here.",
                "[s30] Dara Quinn: five retries still covers a two hour outage",
              ].join("\n"),
            ),
          );
          expect(Option.map(result, ({ segmentSeq }) => segmentSeq)).toEqual(Option.some(18));
        }),
      ),
    );
  });

  it.effect("links a call whose best moment is a chat message to that message", () => {
    const findMany = vi.fn(() =>
      Effect.succeed([
        {
          id: "call-1",
          postId: "post-9",
          teamId: "circle-1",
          startedAt: null,
          createdAt: new Date("2026-09-27T09:00:00.000Z"),
        },
      ]),
    );
    const hydrate = makeCallResultHydrator({ call: { findMany } } as never);

    return hydrate({ circles: [circle], hits: [chatHit], subject: SUBJECT }).pipe(
      Effect.tap((results) =>
        Effect.sync(() => {
          expect(Option.map(HashMap.get(results, "call-1"), ({ url }) => url)).toEqual(
            Option.some(
              expect.stringContaining(
                "/call/call-1/summary?source=citation&pane=chat&message=chat-4",
              ),
            ),
          );
        }),
      ),
    );
  });

  it.effect("falls back to the call summary when nothing said on the call matched", () => {
    const findMany = vi.fn(() =>
      Effect.succeed([
        {
          id: "call-1",
          postId: "post-9",
          teamId: "circle-1",
          startedAt: null,
          createdAt: new Date("2026-09-27T09:00:00.000Z"),
        },
      ]),
    );
    const hydrate = makeCallResultHydrator({ call: { findMany } } as never);

    return hydrate({ circles: [circle], hits: [summaryHit], subject: SUBJECT }).pipe(
      Effect.tap((results) =>
        Effect.sync(() => {
          expect(Option.map(HashMap.get(results, "call-1"), ({ excerpt }) => excerpt)).toEqual(
            Option.some("Summary: Agreed to test a cap of five retries."),
          );
        }),
      ),
    );
  });

  it.effect("skips the database when no call matched", () => {
    const findMany = vi.fn();
    const hydrate = makeCallResultHydrator({ call: { findMany } } as never);

    return hydrate({ circles: [circle], hits: [postHit], subject: SUBJECT }).pipe(
      Effect.tap((results) =>
        Effect.sync(() => {
          expect(HashMap.size(results)).toBe(0);
          expect(findMany).not.toHaveBeenCalled();
        }),
      ),
    );
  });
});
