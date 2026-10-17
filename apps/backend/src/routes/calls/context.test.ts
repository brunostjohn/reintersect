import type { Prisma } from "@reintersect/database";
import type { Context } from "effect";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { AgentMemory } from "@reintersect/agent-memory";
import { ReintersectSearch } from "@reintersect/background-jobs/ai/tools";
import { CALL_SUMMARY_SCHEMA_VERSION, type CallSummary } from "@reintersect/calls";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  FABIA_MEMBER_ID,
  FABIA_TEAM_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { callLiveTopicsKey } from "@reintersect/effect/calls";
import { MeilisearchError, MeilisearchGenericCause } from "@reintersect/effect/errors";
import { getConversationPermalink } from "@reintersect/effect/schema";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { appUrl, userDisplayName } from "@reintersect/effect/utils";
import { Effect, Option, TestClock } from "effect";
import { vi } from "vitest";
import {
  CallRoutesTestLayer,
  CallsConfigProvider,
  FABIA_AUTH,
  seedCall,
  seedSummarizedCall,
} from "./callTestFixtures";
import { callContextFor } from "./context";

const NOW_MS = Date.parse("2026-09-24T12:00:00.000Z");
const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;
const CIRCLE_SCOPE_KEY = `circle:${ALL_HANDS_TEAM_ID}`;

const TOPICS = { revision: 2, topics: ["R&D grant sign-off", "pricing page"], atMs: 60_000 };
const TOPICS_QUERY = "R&D grant sign-off, pricing page";

interface RetrieveCall {
  readonly query: string;
  readonly scopes: ReadonlyArray<unknown>;
}

const state = vi.hoisted(() => ({
  extrasEnabled: true,
  memories: [] as ReadonlyArray<unknown>,
  relatedMemories: [] as ReadonlyArray<unknown>,
  queries: [] as Array<string>,
  retrievals: [] as Array<RetrieveCall>,
  searches: [] as Array<unknown>,
  searchResults: [] as ReadonlyArray<unknown>,
  memoryFails: false,
  searchFails: false,
}));

vi.mock("#memoryExtrasFlag", async () => {
  const effect = await import("effect");

  return { memoryExtrasEnabled: () => effect.Effect.succeed(state.extrasEnabled) };
});

const SEARCH_DOWN = new MeilisearchError({
  cause: new MeilisearchGenericCause({ originalError: Option.none(), message: "down" }),
});

const fakeAgentMemory = {
  retrieve: (options: RetrieveCall) => {
    state.queries.push(options.query);
    state.retrievals.push(options);

    if (options.query !== TOPICS_QUERY) return Effect.succeed(state.memories);

    return state.memoryFails ? Effect.fail(SEARCH_DOWN) : Effect.succeed(state.relatedMemories);
  },
  entities: { findPeople: () => Effect.succeed([]) },
} as unknown as Context.Tag.Service<typeof AgentMemory>;

const fakeSearch = {
  search: (options: unknown) => {
    state.searches.push(options);

    return state.searchFails
      ? Effect.fail(SEARCH_DOWN)
      : Effect.succeed({ hasMore: false, results: state.searchResults });
  },
} as unknown as ReintersectSearch;

const provide = <A, E, R>(self: Effect.Effect<A, E, R>) =>
  self.pipe(
    Effect.provideService(AgentMemory, fakeAgentMemory),
    Effect.provideService(ReintersectSearch, fakeSearch),
    Effect.withConfigProvider(CallsConfigProvider),
    Effect.provide(CallRoutesTestLayer),
  );

const summary = (nextSteps: CallSummary["nextSteps"]): CallSummary => ({
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Billing moves in October",
  overview: { text: "The team agreed to move billing in October.", cites: ["s0"] },
  purposes: ["decide"],
  counterpart: null,
  nextSteps,
  topics: [
    {
      title: "Billing move",
      purpose: "decide",
      items: [{ _tag: "agreement", text: "Billing moves in October.", cites: ["s3"] }],
    },
  ],
});

const FABIA_ITEM = { owner: "m1", text: "Draft the billing plan.", due: null, cites: ["s1"] };
const BRUNO_ITEM = { owner: "m2", text: "Book the vendor call.", due: null, cites: ["s2"] };
const GUEST_ITEM = { owner: "g1", text: "Send the contract.", due: null, cites: ["s2"] };

interface SeedPresentOptions {
  readonly callId: string;
  readonly memberId: string;
  readonly present: boolean;
}

const seedMemberParticipant = Effect.fn("test.seedMemberParticipant")(function* ({
  callId,
  memberId,
  present,
}: SeedPresentOptions) {
  const db = yield* PrismaService;

  yield* db.callParticipant.create({
    data: { callId, kind: "member", identity: `member:${memberId}`, memberId, present },
  });
});

interface CallSourceOptions {
  readonly callId: string;
  readonly postId: string;
  readonly quote: string;
  readonly seq: number;
  readonly startMs: number;
}

const callSource = ({ callId, postId, quote, seq, startMs }: CallSourceOptions) => ({
  create: {
    sourceKind: "call" as const,
    sourceKey: `call:${callId}:v0:s${seq}`,
    callId,
    postId,
    callTranscriptVersion: 0,
    callSegmentSeq: seq,
    callSegmentStartMs: startMs,
    quote,
    observedAt: new Date(NOW_MS - DAY_MS + startMs),
  },
});

interface SeedCircleMemoryOptions {
  readonly kind: "decision" | "commitment";
  readonly text: string;
  readonly tag?: string;
  readonly aboutMemberId?: string;
  readonly dueAt?: Date;
  readonly validUntil?: Date;
  readonly supersededAt?: Date;
  readonly keptAt?: Date;
  readonly source?: CallSourceOptions;
}

const seedCircleMemory = Effect.fn("test.seedCircleMemory")(function* ({
  source,
  ...memory
}: SeedCircleMemoryOptions) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.agentMemory.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "circle",
      scopeKey: CIRCLE_SCOPE_KEY,
      teamId: ALL_HANDS_TEAM_ID,
      contentHash: `call-context-${id}`,
      ...memory,
      ...(source === undefined ? {} : { provenance: callSource(source) }),
    },
  });

  return id;
});

const memberName = Effect.fn("test.memberName")(function* (memberId: string) {
  const db = yield* PrismaService;

  const member = yield* db.member.findUniqueOrThrow({
    where: { id: memberId },
    select: { user: { select: { name: true, firstName: true, lastName: true } } },
  });

  return userDisplayName(member.user);
});

const recapLink = (postId: string, callId: string) =>
  `${appUrl}/circles/all-hands/conversation/${postId}/call/${callId}/summary?source=citation`;

type SeedMemoryData = Omit<
  Prisma.AgentMemoryUncheckedCreateInput,
  "id" | "organizationId" | "contentHash"
>;

const seedMemory = Effect.fn("test.seedMemory")(function* (data: SeedMemoryData) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.agentMemory.create({
    data: { id, organizationId: REINTERSECT_ORG_ID, contentHash: `related-${id}`, ...data },
  });

  return id;
});

const seedTopics = Effect.fn("test.seedTopics")(function* (callId: string) {
  const redis = yield* RedisClientService;

  yield* redis.set(callLiveTopicsKey(callId), TOPICS);
});

const paragraphDocument = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

interface SeedDecisionRecordOptions {
  readonly postId: string;
  readonly title: string;
}

const seedDecisionRecord = Effect.fn("test.seedDecisionRecord")(function* ({
  postId,
  title,
}: SeedDecisionRecordOptions) {
  const db = yield* PrismaService;

  const runId = createId();
  const decisionId = createId();

  yield* db.teamMessageBoardPost.create({
    data: {
      id: postId,
      authorId: FABIA_MEMBER_ID,
      teamId: FABIA_TEAM_ID,
      title: paragraphDocument(title),
      content: paragraphDocument(title),
    },
  });
  yield* db.teamMessageBoardPostDecisionRun.create({
    data: { id: runId, postId, requestedByMemberId: FABIA_MEMBER_ID, status: "published" },
  });
  yield* db.teamMessageBoardPostDecision.create({
    data: {
      id: decisionId,
      postId,
      sourceRunId: runId,
      titleText: title,
      document: paragraphDocument(title),
      summaryText: title,
      resolvedById: FABIA_MEMBER_ID,
    },
  });

  return decisionId;
});

const ALL_HANDS_CIRCLE = {
  emoji: "👩‍💻",
  id: ALL_HANDS_TEAM_ID,
  name: "All Hands",
  slug: "all-hands",
};

const FABIA_CIRCLE = { emoji: "👩‍💻", id: FABIA_TEAM_ID, name: "Fabia Only", slug: "fabia-only" };

const conversationResult = (id: string, title: string) => ({
  kind: "conversation",
  id,
  title,
  authorName: "Bruno",
  circle: ALL_HANDS_CIRCLE,
  createdAt: new Date(NOW_MS - 3 * DAY_MS),
  excerpt: `${title} draft`,
  url: `${appUrl}/circles/all-hands/conversation/${id}`,
});

describe("callContextFor", () => {
  beforeEach(() => {
    state.extrasEnabled = true;
    state.memories = [];
    state.relatedMemories = [];
    state.queries = [];
    state.retrievals = [];
    state.searches = [];
    state.searchResults = [];
    state.memoryFails = false;
    state.searchFails = false;
  });

  it.effect("brings in what's settled, what's open for the people here and the last call", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* TestClock.setTime(NOW_MS);

      const callId = createId();
      const previousCallId = createId();
      const postId = `${callId}-post`;
      const endedAt = new Date(NOW_MS - DAY_MS + HOUR_MS);

      yield* seedSummarizedCall({
        callId: previousCallId,
        postId,
        title: "Kickoff",
        endedAt,
        summary: summary([FABIA_ITEM, BRUNO_ITEM, GUEST_ITEM]),
        attendees: [
          { memberId: FABIA_MEMBER_ID, firstJoinedAt: new Date(NOW_MS - DAY_MS) },
          { memberId: BRUNO_MEMBER_ID, firstJoinedAt: new Date(NOW_MS - DAY_MS + 60_000) },
        ],
      });
      yield* seedCall({ callId, status: "live", postId, startedAt: new Date(NOW_MS - HOUR_MS) });
      yield* seedMemberParticipant({ callId, memberId: FABIA_MEMBER_ID, present: true });
      yield* seedMemberParticipant({ callId, memberId: BRUNO_MEMBER_ID, present: true });
      yield* seedMemberParticipant({ callId, memberId: AUSTIN_MEMBER_ID, present: false });

      const decisionId = yield* seedCircleMemory({
        kind: "decision",
        text: "Billing moves to the platform circle in October.",
        source: {
          callId: previousCallId,
          postId,
          quote: "Let's move billing over in October.",
          seq: 3,
          startMs: 65_000,
        },
      });
      const brunoCommitment = yield* seedCircleMemory({
        kind: "commitment",
        text: "Bruno: Book the vendor call.",
        aboutMemberId: BRUNO_MEMBER_ID,
        dueAt: new Date(NOW_MS + DAY_MS),
        source: {
          callId: previousCallId,
          postId,
          quote: "I'll book the vendor call.",
          seq: 2,
          startMs: 42_000,
        },
      });
      const fabiaCommitment = yield* seedCircleMemory({
        kind: "commitment",
        text: "Fabia: Draft the billing plan.",
        aboutMemberId: FABIA_MEMBER_ID,
      });
      yield* seedCircleMemory({
        kind: "commitment",
        text: "Austin: Review the invoices.",
        aboutMemberId: AUSTIN_MEMBER_ID,
      });
      yield* seedCircleMemory({
        kind: "commitment",
        text: "Bruno: Call the old vendor.",
        aboutMemberId: BRUNO_MEMBER_ID,
        supersededAt: new Date(NOW_MS - HOUR_MS),
      });
      yield* seedCircleMemory({
        kind: "commitment",
        text: "Bruno: Renew the old contract.",
        aboutMemberId: BRUNO_MEMBER_ID,
        validUntil: new Date(NOW_MS - HOUR_MS),
      });
      yield* seedCircleMemory({
        kind: "commitment",
        text: "Bruno: Send the signed order form.",
        aboutMemberId: BRUNO_MEMBER_ID,
        keptAt: new Date(NOW_MS - HOUR_MS),
      });
      yield* seedCircleMemory({
        kind: "commitment",
        text: "Greta Guest (Northwind) will send the contract.",
        tag: "counterpart_promise",
        dueAt: new Date(NOW_MS + HOUR_MS),
        source: {
          callId: previousCallId,
          postId,
          quote: "We'll send the contract over.",
          seq: 2,
          startMs: 42_000,
        },
      });

      state.memories = [
        {
          createdAt: new Date(NOW_MS - DAY_MS),
          id: decisionId,
          kind: "decision",
          sources: [],
          text: "Billing moves to the platform circle in October.",
        },
      ];

      const context = yield* callContextFor({ callId, auth: FABIA_AUTH });
      const brunoName = yield* memberName(BRUNO_MEMBER_ID);
      const fabiaName = yield* memberName(FABIA_MEMBER_ID);

      expect(state.queries).toStrictEqual(["Launch plan\nLet us agree the launch plan."]);
      expect(context.settled).toStrictEqual({
        decisions: [
          {
            kind: "call",
            memoryId: decisionId,
            callId: previousCallId,
            title: "Billing moves to the platform circle in October.",
            permalink: `${recapLink(postId, previousCallId)}&segment=3`,
            decidedOn: NOW_MS - DAY_MS + 65_000,
            sourceLabel: "Call · Kickoff · 1:05",
            quote: "Let's move billing over in October.",
          },
        ],
        owners: [],
      });
      expect(context.open).toStrictEqual([
        {
          memoryId: brunoCommitment,
          memberId: BRUNO_MEMBER_ID,
          name: brunoName,
          text: "Bruno: Book the vendor call.",
          dueAt: NOW_MS + DAY_MS,
          permalink: `${recapLink(postId, previousCallId)}&segment=2`,
          sourceLabel: "Call · Kickoff · 0:42",
          quote: "I'll book the vendor call.",
        },
        {
          memoryId: fabiaCommitment,
          memberId: FABIA_MEMBER_ID,
          name: fabiaName,
          text: "Fabia: Draft the billing plan.",
          dueAt: null,
          permalink: null,
          sourceLabel: null,
          quote: null,
        },
      ]);
      expect(context.lastCall).toStrictEqual({
        callId: previousCallId,
        title: "Kickoff",
        endedAt: endedAt.getTime(),
        headline: "Billing moves in October",
        permalink: recapLink(postId, previousCallId),
        nextSteps: [FABIA_ITEM],
      });
      expect(yield* posthog.getCapturedEvents).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            event: "call_context_served",
            properties: expect.objectContaining({
              call_id: callId,
              settled: 1,
              owners: 0,
              open_commitments: 2,
              last_call: true,
            }),
          }),
        ]),
      );
    }).pipe(provide),
  );

  it.effect("never offers the call itself as the last call", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW_MS);

      const callId = createId();

      yield* seedSummarizedCall({
        callId,
        postId: `${callId}-post`,
        title: "Kickoff",
        endedAt: new Date(NOW_MS - HOUR_MS),
        summary: summary([FABIA_ITEM]),
        attendees: [{ memberId: FABIA_MEMBER_ID, firstJoinedAt: new Date(NOW_MS - 2 * HOUR_MS) }],
      });

      const context = yield* callContextFor({ callId, auth: FABIA_AUTH });

      expect(context.lastCall).toBeNull();
    }).pipe(provide),
  );

  it.effect("shows the last call without anyone else's next steps", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW_MS);

      const callId = createId();
      const previousCallId = createId();
      const postId = `${callId}-post`;

      yield* seedSummarizedCall({
        callId: previousCallId,
        postId,
        title: null,
        endedAt: new Date(NOW_MS - DAY_MS),
        summary: summary([FABIA_ITEM, GUEST_ITEM]),
        attendees: [{ memberId: BRUNO_MEMBER_ID, firstJoinedAt: new Date(NOW_MS - 2 * DAY_MS) }],
      });
      yield* seedCall({ callId, status: "live", postId, startedAt: new Date(NOW_MS - HOUR_MS) });

      const context = yield* callContextFor({ callId, auth: FABIA_AUTH });

      expect(context.lastCall).toMatchObject({
        callId: previousCallId,
        title: null,
        nextSteps: [],
      });
    }).pipe(provide),
  );

  it.effect("skips calls that ended after this one started or are still processing", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* TestClock.setTime(NOW_MS);

      const callId = createId();
      const earlierCallId = createId();
      const laterCallId = createId();
      const processingCallId = createId();
      const postId = `${callId}-post`;
      const startedAt = new Date(NOW_MS - HOUR_MS);
      const attendees = [{ memberId: FABIA_MEMBER_ID, firstJoinedAt: new Date(NOW_MS - DAY_MS) }];

      yield* seedSummarizedCall({
        callId: earlierCallId,
        postId,
        title: "Kickoff",
        endedAt: new Date(NOW_MS - DAY_MS),
        summary: summary([]),
        attendees,
      });
      yield* seedSummarizedCall({
        callId: laterCallId,
        postId,
        title: "Overlap",
        endedAt: new Date(NOW_MS - HOUR_MS / 2),
        summary: summary([]),
        attendees,
      });
      yield* seedSummarizedCall({
        callId: processingCallId,
        postId,
        title: "Processing",
        endedAt: new Date(NOW_MS - 2 * HOUR_MS),
        summary: summary([]),
        attendees,
      });
      yield* db.call.update({
        where: { id: processingCallId },
        data: { processingStatus: "summarizing" },
      });
      yield* seedCall({ callId, status: "live", postId, startedAt });

      const context = yield* callContextFor({ callId, auth: FABIA_AUTH });

      expect(context.lastCall).toMatchObject({ callId: earlierCallId, title: "Kickoff" });
    }).pipe(provide),
  );

  it.effect("serves only the call's topics without reading memory when the extras are off", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      state.extrasEnabled = false;

      const callId = createId();

      yield* seedCall({ callId, status: "live", startedAt: new Date(0) });
      yield* seedTopics(callId);

      const context = yield* callContextFor({ callId, auth: FABIA_AUTH });

      expect(context).toStrictEqual({
        settled: { decisions: [], owners: [] },
        open: [],
        lastCall: null,
        topics: TOPICS.topics,
        related: [],
      });
      expect(state.queries).toStrictEqual([]);
      expect(state.searches).toStrictEqual([]);
      expect(yield* posthog.getCapturedEvents).not.toEqual(
        expect.arrayContaining([expect.objectContaining({ event: "call_context_served" })]),
      );
    }).pipe(provide),
  );

  it.effect(
    "looks up what is related to what is being said, beyond this call and its conversation",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        yield* TestClock.setTime(NOW_MS);

        const callId = createId();
        const postId = `${callId}-post`;
        const previousCallId = createId();
        const previousPostId = `${previousCallId}-post`;
        const fabiaPostId = createId();
        const otherPostId = createId();
        const replyId = createId();

        yield* seedCall({ callId, status: "live", postId, startedAt: new Date(NOW_MS - HOUR_MS) });
        yield* seedTopics(callId);
        yield* seedSummarizedCall({
          callId: previousCallId,
          postId: previousPostId,
          title: "Kickoff",
          endedAt: new Date(NOW_MS - DAY_MS + HOUR_MS),
          summary: summary([]),
          attendees: [],
        });

        const decisionRecordId = yield* seedDecisionRecord({
          postId: fabiaPostId,
          title: "Fund the R&D grant",
        });
        const decisionId = yield* seedMemory({
          scopeKind: "circle",
          scopeKey: `circle:${FABIA_TEAM_ID}`,
          teamId: FABIA_TEAM_ID,
          kind: "decision",
          text: "The team funds the R&D grant.",
          provenance: {
            create: {
              sourceKind: "decision",
              sourceKey: `decision:${decisionRecordId}`,
              postId: fabiaPostId,
              decisionId: decisionRecordId,
              quote: "We fund the R&D grant.",
              observedAt: new Date(NOW_MS - 2 * DAY_MS),
            },
          },
        });
        const ownCommitmentId = yield* seedMemory({
          scopeKind: "member",
          scopeKey: `member:${FABIA_MEMBER_ID}`,
          memberId: FABIA_MEMBER_ID,
          kind: "commitment",
          text: "Fabia: Send the grant budget.",
          aboutMemberId: FABIA_MEMBER_ID,
          provenance: callSource({
            callId: previousCallId,
            postId: previousPostId,
            quote: "I'll send the grant budget.",
            seq: 2,
            startMs: 42_000,
          }),
        });
        const keptId = yield* seedCircleMemory({
          kind: "commitment",
          text: "Bruno: File the grant form.",
          keptAt: new Date(NOW_MS - HOUR_MS),
        });
        const hereId = yield* seedMemory({
          scopeKind: "circle",
          scopeKey: CIRCLE_SCOPE_KEY,
          teamId: ALL_HANDS_TEAM_ID,
          kind: "decision",
          text: "The launch plan covers the grant.",
          provenance: {
            create: {
              sourceKind: "post",
              sourceKey: `post:${postId}`,
              postId,
              observedAt: new Date(NOW_MS - DAY_MS),
            },
          },
        });

        state.relatedMemories = [
          { id: decisionId, kind: "decision" },
          { id: createId(), kind: "work_state" },
          { id: hereId, kind: "decision" },
          { id: keptId, kind: "commitment" },
          { id: ownCommitmentId, kind: "commitment" },
        ];
        state.searchResults = [
          {
            kind: "decision",
            id: decisionRecordId,
            title: "Fund the R&D grant",
            circle: FABIA_CIRCLE,
            conversationId: fabiaPostId,
            decidedAt: new Date(NOW_MS - 2 * DAY_MS),
            excerpt: "We fund the R&D grant.",
            url: `${appUrl}/circles/fabia-only/conversation/${fabiaPostId}`,
          },
          conversationResult(postId, "Launch plan"),
          {
            kind: "reply",
            id: createId(),
            authorName: "Bruno",
            circle: ALL_HANDS_CIRCLE,
            conversationId: postId,
            conversationTitle: "Launch plan",
            createdAt: new Date(NOW_MS - HOUR_MS),
            excerpt: "Grant first.",
            url: `${appUrl}/circles/all-hands/conversation/${postId}`,
          },
          {
            kind: "call",
            id: callId,
            title: "Launch plan",
            circle: ALL_HANDS_CIRCLE,
            conversationId: postId,
            excerpt: "[s1] Fabia: the grant",
            heldAt: new Date(NOW_MS - HOUR_MS),
            url: recapLink(postId, callId),
          },
          {
            kind: "call",
            id: previousCallId,
            title: "Kickoff",
            circle: ALL_HANDS_CIRCLE,
            conversationId: previousPostId,
            excerpt: "[s4] Agreed, Bruno: we ship the grant form Friday\n[s9] Figure: 40k",
            heldAt: new Date(NOW_MS - DAY_MS),
            segmentSeq: 4,
            url: `${recapLink(previousPostId, previousCallId)}&segment=4`,
          },
          conversationResult(otherPostId, "Pricing page"),
          {
            kind: "reply",
            id: replyId,
            authorName: "Fabia",
            circle: ALL_HANDS_CIRCLE,
            conversationId: otherPostId,
            conversationTitle: "Pricing page",
            createdAt: new Date(NOW_MS - 2 * HOUR_MS),
            excerpt: "",
            url: `${appUrl}/circles/all-hands/conversation/${otherPostId}`,
          },
          conversationResult(createId(), "One too many"),
        ];

        const context = yield* callContextFor({ callId, auth: FABIA_AUTH });
        const circles = yield* db.teamMember.findMany({
          where: { memberId: FABIA_MEMBER_ID, disabled: false },
          select: { teamId: true },
        });
        const lookup = state.retrievals.find(({ query }) => query === TOPICS_QUERY);

        expect(context.topics).toStrictEqual(TOPICS.topics);
        expect(context.related).toStrictEqual([
          {
            id: decisionId,
            kind: "decision",
            title: "Fund the R&D grant",
            quote: "We fund the R&D grant.",
            circleName: "Fabia Only",
            circleEmoji: "👩‍💻",
            permalink: getConversationPermalink({
              origin: appUrl,
              postId: fabiaPostId,
              teamSlug: "fabia-only",
            }),
            at: NOW_MS - 2 * DAY_MS,
          },
          {
            id: ownCommitmentId,
            kind: "commitment",
            title: "Fabia: Send the grant budget.",
            quote: "I'll send the grant budget.",
            circleName: null,
            circleEmoji: null,
            permalink: `${recapLink(previousPostId, previousCallId)}&segment=2`,
            at: NOW_MS - DAY_MS + 42_000,
          },
          {
            id: previousCallId,
            kind: "call",
            title: "Kickoff",
            quote: "Agreed, Bruno: we ship the grant form Friday",
            circleName: "All Hands",
            circleEmoji: "👩‍💻",
            permalink: `${recapLink(previousPostId, previousCallId)}&segment=4`,
            at: NOW_MS - DAY_MS,
          },
          {
            id: otherPostId,
            kind: "conversation",
            title: "Pricing page",
            quote: "Pricing page draft",
            circleName: "All Hands",
            circleEmoji: "👩‍💻",
            permalink: `${appUrl}/circles/all-hands/conversation/${otherPostId}`,
            at: NOW_MS - 3 * DAY_MS,
          },
          {
            id: replyId,
            kind: "reply",
            title: "Pricing page",
            quote: null,
            circleName: "All Hands",
            circleEmoji: "👩‍💻",
            permalink: `${appUrl}/circles/all-hands/conversation/${otherPostId}`,
            at: NOW_MS - 2 * HOUR_MS,
          },
        ]);
        expect(lookup?.scopes).toHaveLength(circles.length + 2);
        expect(lookup?.scopes).toEqual(
          expect.arrayContaining([
            { kind: "member", organizationId: REINTERSECT_ORG_ID, memberId: FABIA_MEMBER_ID },
            { kind: "workspace", organizationId: REINTERSECT_ORG_ID },
            ...circles.map(({ teamId }) => ({
              kind: "circle",
              organizationId: REINTERSECT_ORG_ID,
              teamId,
            })),
          ]),
        );
        expect(state.searches).toStrictEqual([
          {
            input: {
              query: TOPICS_QUERY,
              kinds: ["decision", "conversation", "reply", "call"],
              limit: 12,
            },
            subject: {
              memberId: FABIA_MEMBER_ID,
              orgId: REINTERSECT_ORG_ID,
              userId: FABIA_USER_ID,
            },
          },
        ]);
        expect(yield* posthog.getCapturedEvents).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              event: "call_context_served",
              properties: expect.objectContaining({ call_id: callId, related: 5 }),
            }),
          ]),
        );
      }).pipe(provide),
  );

  it.effect("looks nothing up before anything has been said", () =>
    Effect.gen(function* () {
      const callId = createId();

      yield* seedCall({ callId, status: "live", startedAt: new Date(0) });

      const context = yield* callContextFor({ callId, auth: FABIA_AUTH });

      expect(context.topics).toStrictEqual([]);
      expect(context.related).toStrictEqual([]);
      expect(state.queries).not.toContain(TOPICS_QUERY);
      expect(state.searches).toStrictEqual([]);
    }).pipe(provide),
  );

  it.effect("keeps what one source found when the other fails", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW_MS);

      const callId = createId();
      const otherPostId = createId();

      yield* seedCall({ callId, status: "live", startedAt: new Date(NOW_MS - HOUR_MS) });
      yield* seedCall({ callId: createId(), status: "ended", postId: otherPostId });
      yield* seedTopics(callId);

      const commitmentId = yield* seedMemory({
        scopeKind: "member",
        scopeKey: `member:${FABIA_MEMBER_ID}`,
        memberId: FABIA_MEMBER_ID,
        kind: "commitment",
        text: "Fabia: Price the grant work.",
        provenance: {
          create: {
            sourceKind: "post",
            sourceKey: `post:${otherPostId}`,
            postId: otherPostId,
            observedAt: new Date(NOW_MS - DAY_MS),
          },
        },
      });

      state.relatedMemories = [{ id: commitmentId, kind: "commitment" }];
      state.searchResults = [conversationResult(otherPostId, "Pricing page")];
      state.memoryFails = true;

      const withoutMemory = yield* callContextFor({ callId, auth: FABIA_AUTH });

      state.memoryFails = false;
      state.searchFails = true;

      const withoutSearch = yield* callContextFor({ callId, auth: FABIA_AUTH });

      expect(withoutMemory.related).toMatchObject([{ id: otherPostId, kind: "conversation" }]);
      expect(withoutSearch.related).toStrictEqual([
        {
          id: commitmentId,
          kind: "commitment",
          title: "Fabia: Price the grant work.",
          quote: null,
          circleName: null,
          circleEmoji: null,
          permalink: getConversationPermalink({
            origin: appUrl,
            postId: otherPostId,
            teamSlug: "all-hands",
          }),
          at: NOW_MS - DAY_MS,
        },
      ]);
    }).pipe(provide),
  );

  it.effect("brings in circle chat messages, filed or not, but not the call's own", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW_MS);

      const callId = createId();
      const otherPostId = createId();
      const chatLink = (messageId: string) => `${appUrl}/circles/all-hands#chat-${messageId}`;
      const chatMessage = (messageId: string, conversation: Record<string, string>) => ({
        kind: "chatMessage",
        messageId,
        authorName: "Bruno",
        circle: ALL_HANDS_CIRCLE,
        createdAt: new Date(NOW_MS - HOUR_MS),
        excerpt: `Grant note ${messageId}`,
        link: chatLink(messageId),
        ...conversation,
      });

      yield* seedCall({ callId, status: "live", startedAt: new Date(NOW_MS - HOUR_MS) });
      yield* seedTopics(callId);

      state.searchResults = [
        chatMessage("filed", { conversationId: otherPostId, conversationTitle: "Pricing page" }),
        chatMessage("own", { conversationId: `${callId}-post`, conversationTitle: "Launch plan" }),
        chatMessage("unfiled", {}),
      ];

      const context = yield* callContextFor({ callId, auth: FABIA_AUTH });

      expect(context.related).toStrictEqual([
        {
          id: "filed",
          kind: "reply",
          title: "Pricing page",
          quote: "Grant note filed",
          circleName: "All Hands",
          circleEmoji: "👩‍💻",
          permalink: chatLink("filed"),
          at: NOW_MS - HOUR_MS,
        },
        {
          id: "unfiled",
          kind: "reply",
          title: "All Hands",
          quote: "Grant note unfiled",
          circleName: "All Hands",
          circleEmoji: "👩‍💻",
          permalink: chatLink("unfiled"),
          at: NOW_MS - HOUR_MS,
        },
      ]);
    }).pipe(provide),
  );

  it.effect("refuses someone outside the call's circle before reading anything", () =>
    Effect.gen(function* () {
      const callId = createId();

      yield* seedCall({ callId, status: "live", teamId: BRUNO_TEAM_ID, startedAt: new Date(0) });

      const error = yield* callContextFor({ callId, auth: FABIA_AUTH }).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CallAccessDeniedError", callId, reason: "notMember" });
      expect(state.queries).toStrictEqual([]);
    }).pipe(provide),
  );
});
