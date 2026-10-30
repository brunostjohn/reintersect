import type { DmModelRequest, DmModelResponse } from "./types.ts";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { CircleChatFlag } from "@reintersect/zero/mutations";
import { createAllDbsLayer } from "@reintersect/zero/test";
import {
  Array,
  ConfigProvider,
  Duration,
  Effect,
  Layer,
  Option,
  Redacted,
  Ref,
  Schema,
  TestClock,
} from "effect";
import { readingLinesClear } from "#dmExtras/promises/standaloneTestFixtures";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { holdDmHistoryCursor, runImportedDmHistory } from "./importHistory.ts";
import { DmTaskModel } from "./model.ts";
import { pairFromMembers } from "./pair.ts";
import { runDmStructuring } from "./run.ts";
import { DmExtrasSchedulingLive } from "./schedulingLive.ts";
import { queuePromiseChecks } from "./sweep.ts";

const PAIR = pairFromMembers(BRUNO_MEMBER_ID, FABIA_MEMBER_ID, REINTERSECT_ORG_ID);

const IMPORT_ID = "dm-history-import";

const NOW = Date.parse("2026-10-20T09:00:00.000Z");

const MINUTE = Duration.toMillis(Duration.minutes(1));

const DAY = Duration.toMillis(Duration.days(1));

const FlagOn = Layer.succeed(
  CircleChatFlag,
  CircleChatFlag.of({ isEnabled: () => Effect.succeed(true) }),
);

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  RedisTestLayer,
  AiObservabilityDisabled,
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(FetchHttpClient.layer),
  ),
  FlagOn,
  BackgroundJobsTestLayer,
  DmExtrasSchedulingLive.pipe(Layer.provide(BackgroundJobsTestLayer)),
);

const withFlagOn = Effect.locally(MemoryFeatureGateOverride, true);

const withDefaultConfig = Effect.withConfigProvider(ConfigProvider.fromMap(new Map()));

const withoutModel = Effect.provideService(
  DmTaskModel,
  DmTaskModel.of({ generate: () => Effect.dieMessage("This run shouldn't ask a model") }),
);

const answeringModel = (
  answers: Readonly<Record<string, unknown>>,
  asked: Ref.Ref<ReadonlyArray<string>>,
) =>
  readingLinesClear(
    DmTaskModel.of({
      generate: <A, I extends Record<string, unknown>>({ context, schema }: DmModelRequest<A, I>) =>
        Ref.update(asked, Array.append<string>(context.task)).pipe(
          Effect.as<DmModelResponse<A>>({
            value: Schema.decodeUnknownOption(schema)(answers[context.task]),
            costUsd: Option.some(0.002),
          }),
        ),
    }),
  );

const askedFor = (asked: Ref.Ref<ReadonlyArray<string>>, task: string) =>
  Effect.map(Ref.get(asked), (entries) => Array.filter(entries, (entry) => entry === task));

const seedImport = Effect.flatMap(PrismaService, (db) =>
  db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source: "export",
      status: "completed",
    },
  }),
);

interface DmSeed {
  readonly id: string;
  readonly fromMemberId: string;
  readonly text: string;
  readonly atMs: number;
  readonly imported: boolean;
}

const sourceUserOf = (memberId: string) => (memberId === BRUNO_MEMBER_ID ? "U_BRUNO" : "U_FABIA");

const seedDm = Effect.fn("test.seedImportedDm")(function* ({
  id,
  fromMemberId,
  text,
  atMs,
  imported,
}: DmSeed) {
  const db = yield* PrismaService;

  const toMemberId = fromMemberId === BRUNO_MEMBER_ID ? FABIA_MEMBER_ID : BRUNO_MEMBER_ID;

  yield* db.memberChatMessage.create({
    data: { id, fromMemberId, toMemberId, content: textDocument(text), createdAt: new Date(atMs) },
  });

  if (!imported) return;

  yield* db.chatImportDirectMessage.create({
    data: {
      id: `staged-${id}`,
      importId: IMPORT_ID,
      sourceDmId: "D_BRUNO_FABIA",
      fromSourceUserId: sourceUserOf(fromMemberId),
      toSourceUserId: sourceUserOf(toMemberId),
      sourceMessageId: `${atMs / 1000}.000100`,
      content: textDocument(text),
      plainText: text,
      reactions: [],
      createdAt: new Date(atMs),
      materializedMessageId: id,
      materializedAt: new Date(NOW),
    },
  });
});

const pairRow = Effect.flatMap(PrismaService, (db) =>
  db.dmPairState.findUnique({
    where: { memberAId_memberBId: { memberAId: PAIR.memberAId, memberBId: PAIR.memberBId } },
  }),
);

const dmItems = Effect.flatMap(PrismaService, (db) =>
  db.activityItem.findMany({
    where: { memberId: { in: [BRUNO_MEMBER_ID, FABIA_MEMBER_ID] }, subjectKind: "dm" },
  }),
);

const pairPromises = Effect.flatMap(PrismaService, (db) =>
  db.memberPromise.findMany({
    where: { pairMemberAId: PAIR.memberAId, pairMemberBId: PAIR.memberBId },
    select: { dmMessageId: true, dueAt: true, createdAt: true, status: true },
    orderBy: { createdAt: "asc" },
  }),
);

const runHistory = runImportedDmHistory({
  organizationId: REINTERSECT_ORG_ID,
  memberAId: FABIA_MEMBER_ID,
  memberBId: BRUNO_MEMBER_ID,
});

const hold = (throughAt: number, throughId: string) =>
  holdDmHistoryCursor({
    organizationId: REINTERSECT_ORG_ID,
    memberAId: FABIA_MEMBER_ID,
    memberBId: BRUNO_MEMBER_ID,
    throughAt: new Date(throughAt),
    throughId,
  });

const OLD_AT = NOW - 20 * DAY;

const OVERDUE_AT = NOW - 5 * DAY;

const RECENT_AT = NOW - 2 * DAY;

const QUESTION_AT = NOW - DAY;

const DUE_DATES: Readonly<Record<string, string>> = {
  "dm-old": "2026-10-03",
  "dm-overdue": "2026-10-16",
  "dm-recent": "2026-10-25",
  "dm-pending": "2026-10-23",
};

const promiseOn = (messageId: string, index: number) => ({
  key: `N${index + 1}`,
  messageId,
  ownerId: FABIA_MEMBER_ID,
  counterpartIds: [BRUNO_MEMBER_ID],
  text: "Send Bruno the venue shortlist",
  due: { date: DUE_DATES[messageId] ?? "2026-10-25", time: "17:00" },
  confidence: 0.9,
  replaces: null,
});

const promisesIn = (prompt: string) => ({
  promises: Array.map(
    Array.filter(Object.keys(DUE_DATES), (messageId) =>
      prompt.includes(`  message:\n  [${messageId}]`),
    ),
    promiseOn,
  ),
  withdrawals: [],
});

const promisingModel = (asked: Ref.Ref<ReadonlyArray<string>>) =>
  readingLinesClear(
    DmTaskModel.of({
      generate: <A, I extends Record<string, unknown>>({
        context,
        prompt,
        schema,
      }: DmModelRequest<A, I>) =>
        Ref.update(asked, Array.append<string>(context.task)).pipe(
          Effect.as<DmModelResponse<A>>({
            value: Schema.decodeUnknownOption(schema)(
              context.task === "promise" ? promisesIn(prompt) : { proposals: [] },
            ),
            costUsd: Option.some(0.002),
          }),
        ),
    }),
  );

const seedHistory = Effect.gen(function* () {
  yield* seedImport;
  yield* seedDm({
    id: "dm-old",
    fromMemberId: FABIA_MEMBER_ID,
    text: "I'll send you the venue shortlist by Friday",
    atMs: OLD_AT,
    imported: true,
  });
  yield* seedDm({
    id: "dm-overdue",
    fromMemberId: FABIA_MEMBER_ID,
    text: "I'll send the invoice over tomorrow",
    atMs: OVERDUE_AT,
    imported: true,
  });
  yield* seedDm({
    id: "dm-recent",
    fromMemberId: FABIA_MEMBER_ID,
    text: "I'll book the venue by next Saturday",
    atMs: RECENT_AT,
    imported: true,
  });
  yield* seedDm({
    id: "dm-question",
    fromMemberId: BRUNO_MEMBER_ID,
    text: "Which venue are you leaning towards for the offsite?",
    atMs: QUESTION_AT,
    imported: true,
  });
});

describe("holdDmHistoryCursor", () => {
  it.effect(
    "creates the pair's cursors at the imported history and never moves them backwards",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* hold(NOW - 2 * DAY, "dm-b");

        expect(yield* pairRow).toMatchObject({
          organizationId: REINTERSECT_ORG_ID,
          memberAId: BRUNO_MEMBER_ID,
          memberBId: FABIA_MEMBER_ID,
          promisesThroughAt: new Date(NOW - 2 * DAY),
          promisesThroughId: "dm-b",
          settledAskAt: new Date(NOW - 2 * DAY),
          settledHeardThroughAt: new Date(NOW - 2 * DAY),
          waitingOnMemberIds: [],
          agreedMessageId: null,
          revision: 0,
        });

        yield* hold(NOW - 3 * DAY, "dm-z");
        yield* hold(NOW - 2 * DAY, "dm-a");

        expect(yield* pairRow).toMatchObject({
          promisesThroughAt: new Date(NOW - 2 * DAY),
          promisesThroughId: "dm-b",
          settledHeardThroughAt: new Date(NOW - 2 * DAY),
        });

        yield* hold(NOW - 2 * DAY, "dm-c");

        expect(yield* pairRow).toMatchObject({
          promisesThroughAt: new Date(NOW - 2 * DAY),
          promisesThroughId: "dm-c",
        });

        yield* db.dmPairState.update({
          where: {
            memberAId_memberBId: { memberAId: PAIR.memberAId, memberBId: PAIR.memberBId },
          },
          data: {
            promisesThroughAt: new Date(NOW),
            promisesThroughId: "dm-live",
            settledAskAt: new Date(NOW),
            settledHeardThroughAt: new Date(NOW),
          },
        });
        yield* hold(NOW - DAY, "dm-d");

        expect(yield* pairRow).toMatchObject({
          promisesThroughAt: new Date(NOW),
          promisesThroughId: "dm-live",
          settledAskAt: new Date(NOW),
          settledHeardThroughAt: new Date(NOW),
          revision: 0,
        });
        expect(
          yield* db.dmPairState.count({
            where: {
              OR: [
                { memberAId: BRUNO_MEMBER_ID, memberBId: FABIA_MEMBER_ID },
                { memberAId: FABIA_MEMBER_ID, memberBId: BRUNO_MEMBER_ID },
              ],
            },
          }),
        ).toBe(1);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("runImportedDmHistory", () => {
  it.effect(
    "keeps only recent promises that are not yet due, dated when they were said, without Activity or checks",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const asked = yield* Ref.make<ReadonlyArray<string>>([]);
        const model = promisingModel(asked);

        yield* seedHistory;
        yield* TestClock.setTime(NOW);

        expect(yield* runHistory.pipe(Effect.provideService(DmTaskModel, model))).toStrictEqual({
          _tag: "Structured",
          promises: 1,
          status: true,
        });
        expect(yield* pairPromises).toStrictEqual([
          {
            dmMessageId: "dm-recent",
            dueAt: expect.any(Date),
            createdAt: new Date(RECENT_AT),
            status: "open",
          },
        ]);
        expect(
          yield* db.memberPromiseEvent.findMany({
            where: { kind: "created", lineMessageId: "dm-recent" },
            select: { createdAt: true },
          }),
        ).toStrictEqual([{ createdAt: new Date(RECENT_AT) }]);
        expect(yield* askedFor(asked, "promise")).not.toHaveLength(0);
        expect(yield* pairRow).toMatchObject({
          waitingOnMemberIds: [FABIA_MEMBER_ID],
          waitingEvidenceMessageIds: ["dm-question"],
          waitingSince: new Date(QUESTION_AT),
          promisesThroughAt: new Date(QUESTION_AT),
          promisesThroughId: "dm-question",
          settledHeardThroughAt: new Date(QUESTION_AT),
          revision: 1,
        });
        expect(yield* dmItems).toStrictEqual([]);
        expect(yield* queuePromiseChecks(NOW + MINUTE)).toStrictEqual({
          due: 0,
          overdue: 0,
          idle: 0,
        });

        expect(yield* runHistory.pipe(withoutModel)).toStrictEqual({
          _tag: "Skipped",
          reason: "already_structured",
        });
        expect(yield* pairPromises).toHaveLength(1);
      }).pipe(withFlagOn, withDefaultConfig, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "records no Waiting on once the imported ask has gone quiet",
    () =>
      Effect.gen(function* () {
        yield* seedImport;
        yield* seedDm({
          id: "dm-stale-question",
          fromMemberId: BRUNO_MEMBER_ID,
          text: "Which venue did you book for the offsite?",
          atMs: NOW - 10 * DAY,
          imported: true,
        });
        yield* TestClock.setTime(NOW);
        yield* runHistory.pipe(withoutModel);

        expect(yield* pairRow).toMatchObject({
          waitingOnMemberIds: [],
          waitingSince: null,
          promisesThroughId: "dm-stale-question",
        });
        expect(yield* dmItems).toStrictEqual([]);
      }).pipe(withFlagOn, withDefaultConfig, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "records an agreement reached in the history at the time it was reached, and the next live DM leaves it alone",
    () =>
      Effect.gen(function* () {
        const asked = yield* Ref.make<ReadonlyArray<string>>([]);
        const model = answeringModel(
          {
            settled: {
              proposals: [
                {
                  proposalId: "dm-proposal",
                  kind: "way_of_working",
                  commits: true,
                  acceptanceIds: ["dm-accept"],
                  objectionIds: [],
                  statement: "Retry webhooks for 24 hours, then dead letter them",
                },
              ],
            },
          },
          asked,
        );

        yield* seedImport;
        yield* seedDm({
          id: "dm-proposal",
          fromMemberId: BRUNO_MEMBER_ID,
          text: "we should retry webhooks for 24 hours, then dead letter them",
          atMs: NOW - 3 * DAY,
          imported: true,
        });
        yield* seedDm({
          id: "dm-accept",
          fromMemberId: FABIA_MEMBER_ID,
          text: "sounds good",
          atMs: NOW - 3 * DAY + MINUTE,
          imported: true,
        });
        yield* TestClock.setTime(NOW);
        yield* runHistory.pipe(Effect.provideService(DmTaskModel, model));

        expect(yield* pairRow).toMatchObject({
          agreedMessageId: "dm-proposal",
          agreedAt: new Date(NOW - 3 * DAY + MINUTE),
          structuredAt: new Date(NOW),
        });
        expect(yield* askedFor(asked, "settled")).toHaveLength(1);

        yield* seedDm({
          id: "dm-live",
          fromMemberId: FABIA_MEMBER_ID,
          text: "the venue tour is on Thursday afternoon",
          atMs: NOW + MINUTE,
          imported: false,
        });
        yield* TestClock.setTime(NOW + 2 * MINUTE);
        yield* runDmStructuring({ pairKey: PAIR.pairKey, requestKey: "live-run" }).pipe(
          Effect.provideService(DmTaskModel, model),
        );

        expect(yield* pairRow).toMatchObject({
          agreedMessageId: "dm-proposal",
          agreedAt: new Date(NOW - 3 * DAY + MINUTE),
          promisesThroughId: "dm-live",
        });
        expect(yield* askedFor(asked, "settled")).toHaveLength(1);
        expect(yield* dmItems).toStrictEqual([]);
      }).pipe(withFlagOn, withDefaultConfig, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("the first live DM after imported history", () => {
  it.effect(
    "reads the history only as context: no promises from it and no overdue checks",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const asked = yield* Ref.make<ReadonlyArray<string>>([]);
        const model = promisingModel(asked);

        yield* seedImport;
        yield* seedDm({
          id: "dm-overdue",
          fromMemberId: FABIA_MEMBER_ID,
          text: "I'll send the invoice over tomorrow",
          atMs: OVERDUE_AT,
          imported: true,
        });
        yield* seedDm({
          id: "dm-recent",
          fromMemberId: FABIA_MEMBER_ID,
          text: "I'll book the venue by next Saturday",
          atMs: RECENT_AT,
          imported: true,
        });
        yield* hold(RECENT_AT, "dm-recent");
        yield* seedDm({
          id: "dm-live",
          fromMemberId: BRUNO_MEMBER_ID,
          text: "the venue tour is on Thursday afternoon",
          atMs: NOW,
          imported: false,
        });
        yield* TestClock.setTime(NOW + MINUTE);
        yield* runDmStructuring({ pairKey: PAIR.pairKey, requestKey: "live-run" }).pipe(
          Effect.provideService(DmTaskModel, model),
        );

        expect(yield* askedFor(asked, "promise")).toStrictEqual([]);
        expect(yield* askedFor(asked, "settled")).toStrictEqual([]);
        expect(yield* db.memberPromise.count({ where: { pairMemberAId: PAIR.memberAId } })).toBe(0);
        expect(yield* pairRow).toMatchObject({
          promisesThroughId: "dm-live",
          waitingOnMemberIds: [],
        });
        expect(yield* queuePromiseChecks(NOW + 2 * MINUTE)).toStrictEqual({
          due: 0,
          overdue: 0,
          idle: 0,
        });
        expect(yield* dmItems).toStrictEqual([]);
      }).pipe(withFlagOn, withDefaultConfig, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("a live DM still waiting for its run while history lands", () => {
  it.effect(
    "holds the cursor just before it so the next live run still reads its promise",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const asked = yield* Ref.make<ReadonlyArray<string>>([]);
        const model = promisingModel(asked);
        const pendingAt = NOW - 2 * DAY;

        yield* seedImport;
        yield* seedDm({
          id: "dm-earlier",
          fromMemberId: BRUNO_MEMBER_ID,
          text: "the venue tour is on Thursday afternoon",
          atMs: NOW - 3 * DAY,
          imported: false,
        });
        yield* db.dmPairState.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            memberAId: PAIR.memberAId,
            memberBId: PAIR.memberBId,
            promisesThroughAt: new Date(NOW - 3 * DAY),
            promisesThroughId: "dm-earlier",
            revision: 1,
          },
        });
        yield* seedDm({
          id: "dm-pending",
          fromMemberId: FABIA_MEMBER_ID,
          text: "I'll send you the venue shortlist by Friday",
          atMs: pendingAt,
          imported: false,
        });
        yield* seedDm({
          id: "dm-slack",
          fromMemberId: BRUNO_MEMBER_ID,
          text: "Which venue are you leaning towards for the offsite?",
          atMs: NOW - DAY,
          imported: true,
        });
        yield* hold(NOW - DAY, "dm-slack");

        expect(yield* pairRow).toMatchObject({
          promisesThroughAt: new Date(pendingAt),
          promisesThroughId: "",
          settledAskAt: new Date(pendingAt - 1),
          settledHeardThroughAt: new Date(pendingAt - 1),
          revision: 1,
        });

        yield* TestClock.setTime(NOW);

        expect(yield* runHistory.pipe(Effect.provideService(DmTaskModel, model))).toStrictEqual({
          _tag: "Structured",
          promises: 0,
          status: false,
        });
        expect(yield* pairRow).toMatchObject({ promisesThroughId: "", revision: 1 });
        expect(yield* askedFor(asked, "promise")).toStrictEqual([]);

        yield* TestClock.setTime(NOW + MINUTE);
        yield* runDmStructuring({ pairKey: PAIR.pairKey, requestKey: "live-run" }).pipe(
          Effect.provideService(DmTaskModel, model),
        );

        expect(yield* askedFor(asked, "promise")).toHaveLength(1);
        expect(yield* pairPromises).toMatchObject([{ dmMessageId: "dm-pending", status: "open" }]);
        expect(yield* pairRow).toMatchObject({ promisesThroughId: "dm-slack", revision: 2 });
        expect(yield* dmItems).toStrictEqual([]);
      }).pipe(withFlagOn, withDefaultConfig, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
