import type { Context } from "effect";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { AgentMemory } from "@reintersect/agent-memory";
import { CALL_SUMMARY_SCHEMA_VERSION, type CallSummary } from "@reintersect/calls";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test";
import { appUrl, userDisplayName } from "@reintersect/effect/utils";
import { Effect, TestClock } from "effect";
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

const state = vi.hoisted(() => ({
  extrasEnabled: true,
  memories: [] as ReadonlyArray<unknown>,
  queries: [] as Array<string>,
}));

vi.mock("#memoryExtrasFlag", async () => {
  const effect = await import("effect");

  return { memoryExtrasEnabled: () => effect.Effect.succeed(state.extrasEnabled) };
});

const fakeAgentMemory = {
  retrieve: ({ query }: { readonly query: string }) => {
    state.queries.push(query);

    return Effect.succeed(state.memories);
  },
  entities: { findPeople: () => Effect.succeed([]) },
} as unknown as Context.Tag.Service<typeof AgentMemory>;

const provide = <A, E, R>(self: Effect.Effect<A, E, R>) =>
  self.pipe(
    Effect.provideService(AgentMemory, fakeAgentMemory),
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

describe("callContextFor", () => {
  beforeEach(() => {
    state.extrasEnabled = true;
    state.memories = [];
    state.queries = [];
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

  it.effect("serves the empty context without reading memory when the extras are off", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      state.extrasEnabled = false;

      const callId = createId();

      yield* seedCall({ callId, status: "live", startedAt: new Date(0) });

      const context = yield* callContextFor({ callId, auth: FABIA_AUTH });

      expect(context).toStrictEqual({
        settled: { decisions: [], owners: [] },
        open: [],
        lastCall: null,
      });
      expect(state.queries).toStrictEqual([]);
      expect(yield* posthog.getCapturedEvents).not.toEqual(
        expect.arrayContaining([expect.objectContaining({ event: "call_context_served" })]),
      );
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
