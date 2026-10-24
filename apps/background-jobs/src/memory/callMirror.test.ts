import type { CallSummary } from "@reintersect/calls";
import type { ScheduleCallExtractionOptions } from "#memory/scheduling";
import type { ScheduleCallDebriefOptions } from "#services/callDebriefScheduling";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { MeilisearchTestLayer, PosthogTest } from "@reintersect/effect/test";
import { userDisplayName } from "@reintersect/effect/utils";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { beforeEach, vi } from "vitest";
import { MEMORY_EXTRACTION_DELAY_MS, MemoryScheduling } from "#memory/scheduling";
import { CallDebriefScheduling } from "#services/callDebriefScheduling";
import { SearchSyncScheduler } from "#services/searchSync";
import { memorySchedulingNoop } from "#testFixtures/memoryScheduling";

const flags = vi.hoisted(() => ({ extras: true }));

vi.mock("#memory/extrasFlag", async (importOriginal) => {
  const { Effect: EffectRuntime } = await import("effect");

  return {
    ...(await importOriginal<typeof import("#memory/extrasFlag")>()),
    memoryExtrasOn: () => EffectRuntime.succeed(flags.extras),
  };
});

const { mirrorCallMemory } = await import("#memory/callMirror");

const CALL_ID = "memory-call-mirror";
const LATER_CALL_ID = "memory-call-mirror-later";
const CALL_STARTED_AT = new Date("2026-09-22T14:00:00.000Z");
const LATER_CALL_STARTED_AT = new Date("2026-10-06T14:00:00.000Z");
const FIRST_SUMMARY_AT = new Date("2026-09-22T15:00:00.000Z");
const SECOND_SUMMARY_AT = new Date("2026-09-22T16:00:00.000Z");
const LATER_SUMMARY_AT = new Date("2026-10-06T15:00:00.000Z");
const CIRCLE_SCOPE_KEY = `circle:${ALL_HANDS_TEAM_ID}`;
const QA_ITEM = "Run QA on the search rewrite.";
const GUEST_STEP = "Send the staging credentials to the circle.";
const UNOWNED_ITEM = "Book the launch retro.";
const FIRST_AGREEMENT = "The search rewrite ships on 30 September 2026.";
const MOVED_AGREEMENT = "The search rewrite ships on 2 October 2026.";
const THEIR_PROMISE = "Ana Ferreira (Acme) will send the staging credentials to the circle.";
const THEIR_PRICE = "Acme said price per seat is $18 per month";
const THEIR_NEW_PRICE = "Acme said price per seat is $22 per month";
const OUR_CHURN = "We told Acme our churn is 3% monthly";

type Speaker = "bruno" | "fabia" | "guest";

interface SeedSegment {
  readonly speaker: Speaker;
  readonly startMs: number;
  readonly text: string;
}

const SEGMENTS: ReadonlyArray<SeedSegment> = [
  { speaker: "bruno", startMs: 0, text: "Let's settle the search rewrite date." },
  { speaker: "bruno", startMs: 3000, text: "We ship it on the 30th of September." },
  { speaker: "fabia", startMs: 6000, text: "I'll run QA on the rewrite before then." },
  { speaker: "guest", startMs: 10_000, text: "I can send the staging credentials over." },
  { speaker: "guest", startMs: 13_000, text: "It's eighteen dollars per seat per month." },
  { speaker: "bruno", startMs: 16_000, text: "Our churn is three percent monthly." },
];

const MOVED_SEGMENTS: ReadonlyArray<SeedSegment> = [
  ...SEGMENTS.slice(0, 1),
  { speaker: "bruno", startMs: 3000, text: "We ship it on the 2nd of October instead." },
  ...SEGMENTS.slice(2),
];

const LATER_SEGMENTS: ReadonlyArray<SeedSegment> = [
  { speaker: "bruno", startMs: 0, text: "Thanks for joining again." },
  {
    speaker: "guest",
    startMs: 4000,
    text: "We sent the staging credentials to the circle yesterday.",
  },
  { speaker: "guest", startMs: 9000, text: "The price is now twenty-two dollars per seat." },
];

const summaryWith = (overrides: Partial<CallSummary> = {}): CallSummary => ({
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Search rewrite date settled",
  overview: { text: "The circle settled the search rewrite date with Acme.", cites: ["s1"] },
  purposes: ["decide"],
  counterpart: { name: "Acme" },
  nextSteps: [
    { owner: "m1", text: QA_ITEM, due: "2026-09-28", cites: ["s3", "s1"] },
    { owner: "g1", text: GUEST_STEP, due: "2026-10-02", cites: ["s4"] },
    { owner: null, text: UNOWNED_ITEM, due: null, cites: ["s1"] },
  ],
  topics: [
    {
      title: "Pilot terms",
      purpose: "decide",
      items: [
        { _tag: "agreement", text: FIRST_AGREEMENT, cites: ["s2"] },
        {
          _tag: "figure",
          label: "Price per seat",
          value: "$18 per month",
          statedBy: "g1",
          cites: ["s5"],
        },
        { _tag: "claim", text: "Our churn is 3% monthly", statedBy: "m2", cites: ["s6"] },
      ],
    },
  ],
  ...overrides,
});

const laterSummary = (): CallSummary => ({
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Acme pilot follow-up",
  overview: { text: "Acme came back with new pricing.", cites: ["s1"] },
  purposes: ["assess"],
  counterpart: { name: "Acme" },
  nextSteps: [],
  topics: [
    {
      title: "Pricing",
      purpose: "assess",
      items: [
        {
          _tag: "figure",
          label: "Price per seat",
          value: "$22 per month",
          statedBy: "g1",
          cites: ["s3"],
        },
      ],
    },
  ],
});

const extractions: ScheduleCallExtractionOptions[] = [];
const synced: string[] = [];
const syncBatches: ReadonlyArray<string>[] = [];
const refreshedScopes: string[] = [];
const debriefs: ScheduleCallDebriefOptions[] = [];

const StubsLayer = Layer.mergeAll(
  Layer.succeed(SearchSyncScheduler, {
    scheduleAgentConversationMessagesSync: () => Effect.void,
    scheduleAssetSync: () => Effect.void,
    scheduleCallTranscriptSync: () => Effect.void,
    scheduleLinkSync: () => Effect.void,
    schedulePostSync: () => Effect.void,
    schedulePostDecisionSync: () => Effect.void,
    scheduleMemorySync: (memoryId: string) =>
      Effect.sync(() => {
        synced.push(memoryId);
      }),
    scheduleMemoriesSync: (memoryIds) =>
      Effect.sync(() => {
        syncBatches.push(memoryIds);
      }),
  }),
  Layer.succeed(MemoryScheduling, {
    ...memorySchedulingNoop,
    scheduleCallExtraction: (options) =>
      Effect.sync(() => {
        extractions.push({ ...options });
      }),
    scheduleProfileRefresh: ({ scopeKey }) =>
      Effect.sync(() => {
        refreshedScopes.push(scopeKey);
      }),
  }),
  Layer.succeed(CallDebriefScheduling, {
    scheduleCallDebrief: (options) =>
      Effect.sync(() => {
        debriefs.push({ ...options });
      }),
  }),
);

const testLayer = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(
    Layer.mergeAll(createAllDbsLayer({ seed: true }), MeilisearchTestLayer, StubsLayer),
  ),
);

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const participantId = (callId: string, speaker: Speaker) => `${callId}-${speaker}`;

interface SeedSegmentsOptions {
  readonly callId: string;
  readonly segments: ReadonlyArray<SeedSegment>;
  readonly transcriptVersion: number;
}

const seedSegments = Effect.fn("test.seedSegments")(function* ({
  callId,
  segments,
  transcriptVersion,
}: SeedSegmentsOptions) {
  const db = yield* PrismaService;

  yield* db.callTranscriptSegment.createMany({
    data: segments.map((segment, index) => ({
      id: `${callId}-v${transcriptVersion}-segment-${index + 1}`,
      callId,
      transcriptVersion,
      seq: index + 1,
      participantId: participantId(callId, segment.speaker),
      listenSessionId: `${callId}-listen`,
      trackSid: `${participantId(callId, segment.speaker)}-track`,
      startMs: segment.startMs,
      endMs: segment.startMs + 2000,
      text: segment.text,
      wordCount: segment.text.split(" ").length,
    })),
  });
});

interface SeedCallOptions {
  readonly callId: string;
  readonly guests: boolean;
  readonly segments: ReadonlyArray<SeedSegment>;
  readonly startedAt: Date;
  readonly summary: CallSummary;
  readonly summaryAt: Date;
}

const seedCall = Effect.fn("test.seedCall")(function* ({
  callId,
  guests,
  segments,
  startedAt,
  summary,
  summaryAt,
}: SeedCallOptions) {
  const db = yield* PrismaService;

  const postId = `${callId}-post`;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: postId,
      authorId: BRUNO_MEMBER_ID,
      content: doc("Quick sync on the search rewrite timeline."),
      teamId: ALL_HANDS_TEAM_ID,
      title: doc("Search rewrite sync"),
    },
  });
  yield* db.call.create({
    data: {
      id: callId,
      organizationId: REINTERSECT_ORG_ID,
      teamId: ALL_HANDS_TEAM_ID,
      postId,
      createdById: BRUNO_MEMBER_ID,
      status: "ended",
      shareToken: `${callId}-share`,
      roomName: `call_${callId}`,
      startedAt,
      timelineOriginMs: BigInt(startedAt.getTime()),
      transcriptVersion: 1,
      processingStatus: "ready",
      summary,
      summaryAt,
      summaryTranscriptVersion: 1,
      participants: {
        create: [
          {
            id: participantId(callId, "bruno"),
            kind: "member",
            identity: `member:${BRUNO_MEMBER_ID}`,
            memberId: BRUNO_MEMBER_ID,
            firstJoinedAt: new Date(startedAt.getTime() + 30_000),
          },
          {
            id: participantId(callId, "fabia"),
            kind: "member",
            identity: `member:${FABIA_MEMBER_ID}`,
            memberId: FABIA_MEMBER_ID,
            firstJoinedAt: startedAt,
          },
          ...(guests
            ? [
                {
                  id: participantId(callId, "guest"),
                  kind: "guest" as const,
                  identity: `guest:${callId}-ana`,
                  guestName: "Ana Ferreira",
                  guestEmail: "ana@acme.example",
                  firstJoinedAt: new Date(startedAt.getTime() + 60_000),
                },
              ]
            : []),
        ],
      },
    },
  });
  yield* db.callListenSession.create({
    data: { id: `${callId}-listen`, callId, runId: `${callId}-run`, startedAt },
  });
  yield* seedSegments({ callId, segments, transcriptVersion: 1 });
});

const seedFirstCall = (summary: CallSummary = summaryWith()) =>
  seedCall({
    callId: CALL_ID,
    guests: true,
    segments: SEGMENTS,
    startedAt: CALL_STARTED_AT,
    summary,
    summaryAt: FIRST_SUMMARY_AT,
  });

const seedLaterCall = seedCall({
  callId: LATER_CALL_ID,
  guests: true,
  segments: LATER_SEGMENTS,
  startedAt: LATER_CALL_STARTED_AT,
  summary: laterSummary(),
  summaryAt: LATER_SUMMARY_AT,
});

const fabiaName = Effect.gen(function* () {
  const db = yield* PrismaService;

  const member = yield* db.member.findUniqueOrThrow({
    where: { id: FABIA_MEMBER_ID },
    select: { user: { select: { name: true, firstName: true, lastName: true } } },
  });

  return userDisplayName(member.user);
});

const circleRows = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.agentMemory.findMany({
    where: { organizationId: REINTERSECT_ORG_ID, scopeKey: CIRCLE_SCOPE_KEY },
    include: {
      provenance: { orderBy: { createdAt: "asc" } },
      entities: { orderBy: { normalizedName: "asc" } },
      relations: true,
    },
    orderBy: [{ createdAt: "asc" }, { text: "asc" }],
  });
});

const mirroredRows = Effect.map(circleRows, (rows) =>
  rows.filter(({ provenance }) => provenance.some(({ callId }) => callId === CALL_ID)),
);

const capturedEvents = (name: string) =>
  Effect.gen(function* () {
    const posthog = yield* PosthogTest;

    const events = yield* posthog.getCapturedEvents;

    return events.filter(({ event }) => event === name);
  });

const runMirror = (transcriptVersion: number, callId = CALL_ID) =>
  mirrorCallMemory({ callId, transcriptVersion });

beforeEach(() => {
  flags.extras = true;
  extractions.length = 0;
  synced.length = 0;
  syncBatches.length = 0;
  refreshedScopes.length = 0;
  debriefs.length = 0;
});

describe("mirrorCallMemory", () => {
  it.effect(
    "mirrors agreements as decisions, both sides' next steps and what each side stated",
    () =>
      Effect.gen(function* () {
        yield* seedFirstCall();
        yield* runMirror(1);

        const name = yield* fabiaName;
        const rows = yield* mirroredRows;
        const events = yield* capturedEvents("agent_memory_mirrored_from_call");
        const byText = (text: string) => rows.find((row) => row.text === text);
        const qa = byText(`${name}: ${QA_ITEM}`);
        const promise = byText(THEIR_PROMISE);
        const unowned = byText(UNOWNED_ITEM);
        const decision = byText(FIRST_AGREEMENT);
        const price = byText(THEIR_PRICE);
        const churn = byText(OUR_CHURN);

        expect(rows).toHaveLength(6);
        expect(qa).toMatchObject({
          kind: "commitment",
          salience: "useful",
          scopeKind: "circle",
          teamId: ALL_HANDS_TEAM_ID,
          aboutMemberId: FABIA_MEMBER_ID,
          dueAt: new Date("2026-09-28T00:00:00.000Z"),
          extractionVersion: null,
          tag: null,
          createdAt: FIRST_SUMMARY_AT,
        });
        expect(qa?.provenance).toEqual([
          expect.objectContaining({
            sourceKind: "call",
            sourceKey: `call:${CALL_ID}:v1:s3`,
            callId: CALL_ID,
            postId: `${CALL_ID}-post`,
            callTranscriptVersion: 1,
            callSegmentSeq: 3,
            callSegmentStartMs: 6000,
            authorMemberId: FABIA_MEMBER_ID,
            observedAt: new Date(CALL_STARTED_AT.getTime() + 6000),
            quote: "I'll run QA on the rewrite before then.",
          }),
        ]);
        expect(promise).toMatchObject({
          kind: "commitment",
          aboutMemberId: null,
          tag: "counterpart_promise",
          dueAt: new Date("2026-10-02T00:00:00.000Z"),
        });
        expect(promise?.entities.map(({ normalizedName, type }) => [normalizedName, type])).toEqual(
          [
            ["acme", "organisation"],
            ["ana ferreira", "person"],
          ],
        );
        expect(promise?.provenance).toEqual([
          expect.objectContaining({
            authorMemberId: null,
            callSegmentSeq: 4,
            quote: "I can send the staging credentials over.",
          }),
        ]);
        expect(unowned).toMatchObject({ kind: "commitment", aboutMemberId: null, tag: null });
        expect(decision).toMatchObject({ kind: "decision", salience: "core", aboutMemberId: null });
        expect(decision?.provenance).toEqual([
          expect.objectContaining({ authorMemberId: BRUNO_MEMBER_ID, callSegmentSeq: 2 }),
        ]);
        expect(price).toMatchObject({
          kind: "knowledge",
          tag: "counterpart_fact",
          aboutMemberId: null,
        });
        expect(price?.entities.map(({ normalizedName, type }) => [normalizedName, type])).toEqual([
          ["acme", "organisation"],
          ["ana ferreira", "person"],
          ["price per seat", "other"],
        ]);
        expect(price?.relations).toEqual([
          expect.objectContaining({
            subjectNormalized: "acme",
            relation: "stated",
            objectNormalized: "price per seat",
          }),
        ]);
        expect(price?.provenance).toEqual([
          expect.objectContaining({ authorMemberId: null, callSegmentSeq: 5 }),
        ]);
        expect(churn).toMatchObject({ kind: "knowledge", tag: "told_counterpart" });
        expect(churn?.entities.map(({ normalizedName, type }) => [normalizedName, type])).toEqual([
          ["acme", "organisation"],
          ["pilot terms", "other"],
        ]);
        expect(churn?.provenance).toEqual([
          expect.objectContaining({ authorMemberId: BRUNO_MEMBER_ID, callSegmentSeq: 6 }),
        ]);
        expect(syncBatches).toHaveLength(1);
        expect([...(syncBatches[0] ?? [])].sort()).toEqual(rows.map(({ id }) => id).sort());
        expect(synced).toEqual([]);
        expect(refreshedScopes).toEqual([CIRCLE_SCOPE_KEY]);
        expect(extractions).toEqual([
          { callId: CALL_ID, delayMs: MEMORY_EXTRACTION_DELAY_MS, transcriptVersion: 1 },
        ]);
        expect(debriefs).toEqual([{ callId: CALL_ID, transcriptVersion: 1 }]);
        expect(events).toHaveLength(1);
        expect(events[0]?.properties).toMatchObject({
          $insert_id: `memory-call-mirrored-${CALL_ID}-v1`,
          added: 6,
          agreements: 1,
          commitments: 2,
          counterpart_facts: 1,
          counterpart_promises: 1,
          kept_by_call: 0,
          retracted: 0,
          superseded: 0,
          told_counterpart: 1,
          transcript_version: 1,
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "registers the counterpart and its contact once however often the job runs",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedFirstCall();
        yield* runMirror(1);
        yield* runMirror(1);

        const counterparts = yield* db.callCounterpart.findMany({
          where: { teamId: ALL_HANDS_TEAM_ID },
          include: { contacts: true },
        });
        const events = yield* capturedEvents("agent_memory_mirrored_from_call");

        expect(counterparts).toEqual([
          expect.objectContaining({
            name: "Acme",
            normalizedName: "acme",
            domain: "acme.example",
            callCount: 1,
            firstCallAt: CALL_STARTED_AT,
            lastCallAt: CALL_STARTED_AT,
            contacts: [
              expect.objectContaining({
                email: "ana@acme.example",
                name: "Ana Ferreira",
                lastCallAt: CALL_STARTED_AT,
              }),
            ],
          }),
        ]);
        expect((yield* mirroredRows).every(({ supersededAt }) => supersededAt === null)).toBe(true);
        expect(events[1]?.properties).toMatchObject({
          added: 0,
          retracted: 0,
          skipped_duplicate: 6,
          superseded: 0,
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "records a deactivated owner's step as unowned",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedFirstCall();
        yield* db.member.update({ where: { id: FABIA_MEMBER_ID }, data: { deactivated: true } });
        yield* runMirror(1);

        const rows = yield* mirroredRows;
        const qa = rows.find((row) => row.text === QA_ITEM);

        expect(qa).toMatchObject({ kind: "commitment", aboutMemberId: null });
        expect(qa?.provenance).toEqual([expect.objectContaining({ authorMemberId: null })]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "supersedes changed items and retracts dropped ones when the summary is regenerated",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedFirstCall();
        yield* runMirror(1);

        const before = yield* mirroredRows;
        const firstDecision = before.find(({ text }) => text === FIRST_AGREEMENT);
        const firstPrice = before.find(({ text }) => text === THEIR_PRICE);
        const promiseBefore = before.find(({ text }) => text === THEIR_PROMISE);

        yield* seedSegments({ callId: CALL_ID, segments: MOVED_SEGMENTS, transcriptVersion: 2 });
        yield* db.call.update({
          where: { id: CALL_ID },
          data: {
            transcriptVersion: 2,
            summaryTranscriptVersion: 2,
            summaryAt: SECOND_SUMMARY_AT,
            summary: summaryWith({
              nextSteps: [
                { owner: "m1", text: QA_ITEM, due: "2026-09-28", cites: ["s3"] },
                { owner: null, text: UNOWNED_ITEM, due: null, cites: ["s1"] },
              ],
              topics: [
                {
                  title: "Pilot terms",
                  purpose: "decide",
                  items: [
                    { _tag: "agreement", text: MOVED_AGREEMENT, cites: ["s2"] },
                    {
                      _tag: "figure",
                      label: "Price per seat",
                      value: "$22 per month",
                      statedBy: "g1",
                      cites: ["s5"],
                    },
                    {
                      _tag: "claim",
                      text: "Our churn is 3% monthly",
                      statedBy: "m2",
                      cites: ["s6"],
                    },
                  ],
                },
              ],
            }),
          },
        });
        synced.length = 0;
        extractions.length = 0;
        yield* runMirror(2);

        const rows = yield* mirroredRows;
        const moved = rows.find(({ text }) => text === MOVED_AGREEMENT);
        const newPrice = rows.find(({ text }) => text === THEIR_NEW_PRICE);
        const byId = (id: string | undefined) => rows.find((row) => row.id === id);
        const current = rows.filter(({ supersededAt }) => supersededAt === null);
        const events = yield* capturedEvents("agent_memory_mirrored_from_call");

        expect(moved?.provenance).toEqual([
          expect.objectContaining({
            callTranscriptVersion: 2,
            callSegmentSeq: 2,
            quote: "We ship it on the 2nd of October instead.",
          }),
        ]);
        expect(byId(firstDecision?.id)?.supersededById).toBe(moved?.id);
        expect(byId(firstPrice?.id)?.supersededById).toBe(newPrice?.id);
        expect(byId(promiseBefore?.id)).toMatchObject({
          supersededById: null,
          retractedReason: "source_removed",
        });
        expect(current.map(({ text }) => text)).toEqual(
          expect.arrayContaining([MOVED_AGREEMENT, UNOWNED_ITEM, THEIR_NEW_PRICE, OUR_CHURN]),
        );
        expect(current).toHaveLength(5);
        expect(events[1]?.properties).toMatchObject({
          $insert_id: `memory-call-mirrored-${CALL_ID}-v2`,
          added: 2,
          retracted: 1,
          skipped_duplicate: 3,
          superseded: 2,
          transcript_version: 2,
        });
        expect(debriefs).toEqual([
          { callId: CALL_ID, transcriptVersion: 1 },
          { callId: CALL_ID, transcriptVersion: 2 },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "chains a counterpart's newer figure onto the older one and keeps a promise heard as sent",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedFirstCall();
        yield* runMirror(1);
        yield* seedLaterCall;
        yield* runMirror(1, LATER_CALL_ID);
        yield* runMirror(1, LATER_CALL_ID);

        const rows = yield* circleRows;
        const oldPrice = rows.find(({ text }) => text === THEIR_PRICE);
        const newPrice = rows.find(({ text }) => text === THEIR_NEW_PRICE);
        const promise = rows.find(({ text }) => text === THEIR_PROMISE);
        const counterpart = yield* db.callCounterpart.findFirstOrThrow({
          where: { teamId: ALL_HANDS_TEAM_ID },
        });
        const kept = yield* capturedEvents("counterpart_promise_kept");

        expect(oldPrice?.supersededById).toBe(newPrice?.id);
        expect(newPrice?.supersededAt).toBeNull();
        expect(promise).toMatchObject({
          supersededAt: null,
          retractedReason: null,
          keptAt: new Date(LATER_CALL_STARTED_AT.getTime() + 4000),
        });
        expect(promise?.provenance.at(-1)).toMatchObject({
          callId: LATER_CALL_ID,
          callSegmentSeq: 2,
          authorMemberId: null,
          quote: "We sent the staging credentials to the circle yesterday.",
        });
        expect(counterpart).toMatchObject({
          callCount: 2,
          firstCallAt: CALL_STARTED_AT,
          lastCallAt: LATER_CALL_STARTED_AT,
        });
        expect(kept).toHaveLength(1);
        expect(kept[0]?.properties).toMatchObject({
          $insert_id: `counterpart-promise-kept-${promise?.id}`,
          call_id: LATER_CALL_ID,
          via: "call",
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps a promise heard from a person who joined from a connected workspace",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedFirstCall();
        yield* runMirror(1);
        yield* seedLaterCall;
        yield* db.callParticipant.update({
          where: { id: participantId(LATER_CALL_ID, "guest") },
          data: {
            kind: "external",
            identity: "external:memory-call-mirror-ana-actor",
            guestEmail: null,
          },
        });
        yield* runMirror(1, LATER_CALL_ID);

        const promise = (yield* circleRows).find(({ text }) => text === THEIR_PROMISE);
        const kept = yield* capturedEvents("counterpart_promise_kept");

        expect(promise).toMatchObject({
          scopeKind: "circle",
          keptAt: new Date(LATER_CALL_STARTED_AT.getTime() + 4000),
        });
        expect(promise?.provenance.at(-1)).toMatchObject({
          callId: LATER_CALL_ID,
          callSegmentSeq: 2,
          authorMemberId: null,
          quote: "We sent the staging credentials to the circle yesterday.",
        });
        expect(kept).toHaveLength(1);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves a kept promise alone when its own call is summarised again",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedFirstCall();
        yield* runMirror(1);

        const promise = (yield* mirroredRows).find(({ text }) => text === THEIR_PROMISE);

        yield* db.agentMemory.update({
          where: { id: promise?.id ?? "" },
          data: { keptAt: new Date("2026-10-01T09:00:00.000Z") },
        });
        yield* db.call.update({
          where: { id: CALL_ID },
          data: { summary: summaryWith({ headline: "Search rewrite date settled again" }) },
        });
        yield* runMirror(1);

        const after = (yield* mirroredRows).filter(({ text }) => text === THEIR_PROMISE);

        expect(after).toHaveLength(1);
        expect(after[0]).toMatchObject({
          id: promise?.id,
          supersededAt: null,
          keptAt: new Date("2026-10-01T09:00:00.000Z"),
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "writes nothing counterpart-shaped for a call with no guests",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedCall({
          callId: CALL_ID,
          guests: false,
          segments: SEGMENTS.filter(({ speaker }) => speaker !== "guest"),
          startedAt: CALL_STARTED_AT,
          summary: summaryWith({ counterpart: null }),
          summaryAt: FIRST_SUMMARY_AT,
        });
        yield* runMirror(1);

        const rows = yield* mirroredRows;

        expect(rows.map(({ tag }) => tag)).not.toContain("told_counterpart");
        expect(rows.map(({ tag }) => tag)).not.toContain("counterpart_fact");
        expect(yield* db.callCounterpart.count({ where: { teamId: ALL_HANDS_TEAM_ID } })).toBe(0);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "skips a transcript version the summary no longer belongs to",
    () =>
      Effect.gen(function* () {
        yield* seedFirstCall();
        yield* runMirror(2);

        expect(yield* mirroredRows).toEqual([]);
        expect(extractions).toEqual([]);
        expect(yield* capturedEvents("agent_memory_mirrored_from_call")).toEqual([]);
        expect(debriefs).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "still registers the counterpart and schedules the extraction while the extras are off",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        flags.extras = false;
        yield* seedFirstCall();
        yield* runMirror(1);

        expect(yield* mirroredRows).toEqual([]);
        expect(yield* capturedEvents("agent_memory_mirrored_from_call")).toEqual([]);
        expect(extractions).toEqual([{ callId: CALL_ID, transcriptVersion: 1 }]);
        expect(debriefs).toEqual([]);
        expect(yield* db.callCounterpart.count({ where: { teamId: ALL_HANDS_TEAM_ID } })).toBe(1);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the mirror and the extraction when analytics fails",
    () =>
      Effect.gen(function* () {
        const posthog = yield* PosthogTest;

        yield* posthog.failCaptures;
        yield* seedFirstCall();
        yield* runMirror(1);

        expect(yield* mirroredRows).toHaveLength(6);
        expect(extractions).toEqual([
          { callId: CALL_ID, delayMs: MEMORY_EXTRACTION_DELAY_MS, transcriptVersion: 1 },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
