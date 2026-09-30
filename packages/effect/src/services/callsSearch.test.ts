import type { RecordAny } from "meilisearch";
import type { CallsAccess, SearchCallsOptions } from "./callsSearch";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { MeilisearchTest, MeilisearchTestLayer } from "#testFixtures/meilisearch";
import {
  callChatDocumentId,
  callDocumentId,
  callHitPermalink,
  callSummaryDocumentId,
  callsAccessFilter,
  callTurnDocumentId,
  callTurnSegmentSeq,
  searchCalls,
} from "./callsSearch";

const ORG_ID = "org-1";
const CIRCLE_ID = "circle-1";
const POST_ID = "post-1";
const CALL_ID = "call1";
const CREATED_AT_MS = Date.UTC(2026, 2, 14, 9);

const ACCESS: CallsAccess = { circleIds: [CIRCLE_ID], orgId: ORG_ID };

const indexedHit = (overrides: RecordAny): RecordAny => ({
  id: callTurnDocumentId({ callId: CALL_ID, firstSeq: 14 }),
  kind: "turn",
  callId: CALL_ID,
  postId: POST_ID,
  teamSlug: "all-hands",
  title: "Billing sync",
  text: "We roll billing out to the pilot group first",
  createdAt: CREATED_AT_MS,
  speakerName: "Dara Quinn",
  summaryKind: null,
  segmentSeq: 14,
  messageId: null,
  _rankingScore: 0.9,
  ...overrides,
});

const search = (options: Partial<SearchCallsOptions>) =>
  searchCalls({ access: ACCESS, keywordOnly: false, limit: 2, query: "billing", ...options });

describe("call document ids", () => {
  it("names each document kind after the call, segment or message it holds", () => {
    expect(callDocumentId(CALL_ID)).toBe("call_call1");
    expect(callTurnDocumentId({ callId: CALL_ID, firstSeq: 14 })).toBe("callturn_call1_14");
    expect(callChatDocumentId("message-7")).toBe("callchat_message-7");
    expect(callSummaryDocumentId({ callId: CALL_ID, summaryKind: "nextStep", index: 3 })).toBe(
      "callsum_call1_nextStep_3",
    );
  });

  it("suffixes the later parts of a chunked turn or chat message", () => {
    expect(callTurnDocumentId({ callId: CALL_ID, firstSeq: 14, part: 1 })).toBe(
      "callturn_call1_14_p1",
    );
    expect(callChatDocumentId("message-7", 0)).toBe("callchat_message-7");
    expect(callChatDocumentId("message-7", 2)).toBe("callchat_message-7_p2");
  });

  it("reads the first segment back from a turn id only", () => {
    expect(callTurnSegmentSeq("callturn_call1_14")).toStrictEqual(Option.some(14));
    expect(callTurnSegmentSeq("callturn_call1_14_p3")).toStrictEqual(Option.some(14));
    expect(callTurnSegmentSeq("callchat_message-7")).toStrictEqual(Option.none());
    expect(callTurnSegmentSeq("callsum_call1_agreement_0")).toStrictEqual(Option.none());
  });
});

describe("callsAccessFilter", () => {
  it("reads only the circles the member belongs to", () => {
    expect(callsAccessFilter(ACCESS)).toBe('orgId = "org-1" AND circleIds IN ["circle-1"]');
  });
});

describe("searchCalls", () => {
  it.effect("searches the calls index by meaning with the circle filter", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* meilisearch.setSearchResponses([[]]);
      yield* search({});
      const [request] = yield* meilisearch.getSearchRequests;

      expect(request?.indexUid).toBe("calls");
      expect(request?.filter).toBe(callsAccessFilter(ACCESS));
      expect(request?.limit).toBe(6);
      expect(request?.hybrid).toStrictEqual({ embedder: "calls-text", semanticRatio: 0.5 });
    }).pipe(Effect.provide(MeilisearchTestLayer)),
  );

  it.effect("narrows by circle and time and drops the hybrid leg for keywords only", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* meilisearch.setSearchResponses([[]]);
      yield* search({
        circleId: CIRCLE_ID,
        fromMs: CREATED_AT_MS,
        keywordOnly: true,
        toMs: CREATED_AT_MS + 1000,
      });
      const [request] = yield* meilisearch.getSearchRequests;

      expect(request?.filter).toBe(
        `${callsAccessFilter(ACCESS)} AND circleIds = "circle-1" AND createdAt >= ${CREATED_AT_MS} AND createdAt <= ${CREATED_AT_MS + 1000}`,
      );
      expect(request?.hybrid).toBeUndefined();
    }).pipe(Effect.provide(MeilisearchTestLayer)),
  );

  it.effect("never searches for a member without circles", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      const hits = yield* search({ access: { circleIds: [], orgId: ORG_ID } });
      const requests = yield* meilisearch.getSearchRequests;

      expect(hits).toStrictEqual([]);
      expect(requests).toStrictEqual([]);
    }).pipe(Effect.provide(MeilisearchTestLayer)),
  );

  it.effect("keeps the best moment per call and honours the limit", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* meilisearch.setSearchResponses([
        [
          indexedHit({ _formatted: { text: "roll billing out" } }),
          indexedHit({ id: "callturn_call1_20", segmentSeq: 20, _rankingScore: 0.6 }),
          indexedHit({
            id: "callchat_message-7",
            kind: "chat",
            callId: "call2",
            segmentSeq: null,
            messageId: "message-7",
            _rankingScore: 0.5,
          }),
          indexedHit({ id: "call_call3", kind: "call", callId: "call3", _rankingScore: 0.4 }),
        ],
      ]);
      const hits = yield* search({});

      expect(hits).toStrictEqual([
        {
          callId: CALL_ID,
          date: CREATED_AT_MS,
          documentId: "callturn_call1_14",
          kind: "turn",
          messageId: null,
          postId: POST_ID,
          score: 0.9,
          segmentSeq: 14,
          snippet: "roll billing out",
          speakerName: "Dara Quinn",
          summaryKind: null,
          teamSlug: "all-hands",
          title: "Billing sync",
        },
        expect.objectContaining({ callId: "call2", kind: "chat", messageId: "message-7" }),
      ]);
    }).pipe(Effect.provide(MeilisearchTestLayer)),
  );
});

describe("callHitPermalink", () => {
  const target = { callId: CALL_ID, postId: POST_ID, teamSlug: "all-hands" } as const;
  const queryOf = (permalink: string) => new URL(permalink).search;

  it("opens the transcript at a turn", () => {
    const permalink = callHitPermalink({
      ...target,
      kind: "turn",
      messageId: null,
      segmentSeq: 14,
    });

    expect(new URL(permalink).pathname).toBe(
      `/circles/all-hands/conversation/${POST_ID}/call/${CALL_ID}/summary`,
    );
    expect(queryOf(permalink)).toBe("?source=citation&pane=transcript&segment=14");
  });

  it("opens the chat at a message and the summary at an item's first cite", () => {
    expect(
      queryOf(
        callHitPermalink({ ...target, kind: "chat", messageId: "message-7", segmentSeq: null }),
      ),
    ).toBe("?source=citation&pane=chat&message=message-7");
    expect(
      queryOf(callHitPermalink({ ...target, kind: "summary", messageId: null, segmentSeq: 31 })),
    ).toBe("?source=citation&segment=31");
    expect(
      queryOf(callHitPermalink({ ...target, kind: "call", messageId: null, segmentSeq: null })),
    ).toBe("?source=citation");
  });
});
