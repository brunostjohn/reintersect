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
import { DmTaskModel } from "./model.ts";
import { pairFromMembers } from "./pair.ts";
import { runDmStructuring } from "./run.ts";

const PAIR = pairFromMembers(BRUNO_MEMBER_ID, FABIA_MEMBER_ID, REINTERSECT_ORG_ID);

const ASKED_AT = Date.parse("2026-10-12T09:00:00.000Z");

const MINUTE = Duration.toMillis(Duration.minutes(1));

const QUESTION = "Which venue did you book for the offsite?";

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
);

const withConfig = (entries: ReadonlyArray<readonly [string, string]>) =>
  Effect.withConfigProvider(ConfigProvider.fromMap(new Map(entries)));

const withFlagOn = Effect.locally(MemoryFeatureGateOverride, true);

const withDefaultConfig = withConfig([]);

const withoutModel = Effect.provideService(
  DmTaskModel,
  DmTaskModel.of({ generate: () => Effect.dieMessage("This run shouldn't ask a model") }),
);

const COMMITMENT = "I'll send you the venue shortlist by Friday";

const PROMISE_ANSWER = {
  promises: [
    {
      key: "N1",
      messageId: "dm-commitment",
      ownerId: FABIA_MEMBER_ID,
      counterpartIds: [BRUNO_MEMBER_ID],
      text: "Send Bruno the venue shortlist",
      due: { date: "2026-10-16", time: "17:00" },
      confidence: 0.9,
      replaces: null,
    },
  ],
  withdrawals: [],
};

const PROPOSAL = "we should retry webhooks for 24 hours, then dead letter them";

const STATEMENT = "Retry webhooks for 24 hours, then dead letter them";

const SETTLED_ANSWER = {
  proposals: [
    {
      proposalId: "dm-proposal",
      kind: "way_of_working",
      commits: true,
      acceptanceIds: ["dm-accept"],
      objectionIds: [],
      statement: STATEMENT,
    },
  ],
};

const MODEL_CALL_COST_USD = 0.002;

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
            costUsd: Option.some(MODEL_CALL_COST_USD),
          }),
        ),
    }),
  );

const askedFor = (asked: Ref.Ref<ReadonlyArray<string>>, task: string) =>
  Effect.map(Ref.get(asked), (entries) => Array.filter(entries, (entry) => entry === task));

const structure = (requestKey: string) => runDmStructuring({ pairKey: PAIR.pairKey, requestKey });

const pairRow = Effect.flatMap(PrismaService, (db) =>
  db.dmPairState.findUnique({
    where: { memberAId_memberBId: { memberAId: PAIR.memberAId, memberBId: PAIR.memberBId } },
  }),
);

const dmItemsFor = (memberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.activityItem.findMany({ where: { memberId, subjectKind: "dm" } }),
  );

interface DmSeed {
  readonly id: string;
  readonly fromMemberId: string;
  readonly toMemberId: string;
  readonly text: string;
  readonly atMs: number;
}

const seedDm = Effect.fn("test.seedDm")(function* ({
  id,
  fromMemberId,
  toMemberId,
  text,
  atMs,
}: DmSeed) {
  const db = yield* PrismaService;

  yield* db.memberChatMessage.create({
    data: { id, fromMemberId, toMemberId, content: textDocument(text), createdAt: new Date(atMs) },
  });
});

const askFabia = seedDm({
  id: "dm-question",
  fromMemberId: BRUNO_MEMBER_ID,
  toMemberId: FABIA_MEMBER_ID,
  text: QUESTION,
  atMs: ASKED_AT,
});

describe("runDmStructuring", () => {
  it.effect(
    "waits on the person a question went to and promotes their DM in Activity",
    () =>
      Effect.gen(function* () {
        yield* askFabia;
        yield* TestClock.setTime(ASKED_AT + MINUTE);

        expect(yield* structure("dm-run-1")).toStrictEqual({
          _tag: "Structured",
          waitingOn: [FABIA_MEMBER_ID],
          agreed: false,
        });
        expect(yield* pairRow).toMatchObject({
          organizationId: REINTERSECT_ORG_ID,
          memberAId: BRUNO_MEMBER_ID,
          memberBId: FABIA_MEMBER_ID,
          waitingOnMemberIds: [FABIA_MEMBER_ID],
          waitingEvidenceMessageIds: ["dm-question"],
          waitingSince: new Date(ASKED_AT + MINUTE),
          structuredAt: new Date(ASKED_AT + MINUTE),
          agreedMessageId: null,
          settledAskAt: null,
          promisesThroughAt: new Date(ASKED_AT),
          promisesThroughId: "dm-question",
          revision: 1,
        });
        expect(yield* dmItemsFor(FABIA_MEMBER_ID)).toMatchObject([
          {
            subjectKey: `dm:${BRUNO_MEMBER_ID}`,
            tier: "needsYou",
            reason: "waitingOnYou",
            reasonActorId: BRUNO_MEMBER_ID,
            target: "dm-question",
            state: "new",
          },
        ]);
        expect(yield* dmItemsFor(BRUNO_MEMBER_ID)).toStrictEqual([]);

        yield* TestClock.setTime(ASKED_AT + 2 * MINUTE);
        yield* structure("dm-run-2");

        expect(yield* pairRow).toMatchObject({
          waitingOnMemberIds: [FABIA_MEMBER_ID],
          waitingSince: new Date(ASKED_AT + MINUTE),
          structuredAt: new Date(ASKED_AT + 2 * MINUTE),
          revision: 2,
        });
        expect(yield* dmItemsFor(FABIA_MEMBER_ID)).toHaveLength(1);
      }).pipe(withFlagOn, withoutModel, withDefaultConfig, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "stops waiting once the partner answers and closes the no-reply follow-up",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* askFabia;
        yield* db.followUp.create({
          data: {
            id: "fu-no-reply",
            organizationId: REINTERSECT_ORG_ID,
            memberId: BRUNO_MEMBER_ID,
            partnerMemberId: FABIA_MEMBER_ID,
            kind: "noReplyBy",
            dmMessageId: "dm-question",
            dueAt: new Date(ASKED_AT + 60 * MINUTE),
          },
        });
        yield* TestClock.setTime(ASKED_AT + MINUTE);
        yield* structure("dm-run-1");
        yield* seedDm({
          id: "dm-answer",
          fromMemberId: FABIA_MEMBER_ID,
          toMemberId: BRUNO_MEMBER_ID,
          text: "The one by the river, booked it yesterday",
          atMs: ASKED_AT + 2 * MINUTE,
        });
        yield* TestClock.setTime(ASKED_AT + 3 * MINUTE);

        expect(yield* structure("dm-run-2")).toStrictEqual({
          _tag: "Structured",
          waitingOn: [],
          agreed: false,
        });
        expect(yield* pairRow).toMatchObject({
          waitingOnMemberIds: [],
          waitingEvidenceMessageIds: [],
          waitingSince: null,
          promisesThroughId: "dm-answer",
          revision: 2,
        });
        expect(
          yield* db.followUp.findUniqueOrThrow({
            where: { id: "fu-no-reply" },
            select: { status: true, closedAt: true },
          }),
        ).toEqual({ status: "answered", closedAt: new Date(ASKED_AT + 3 * MINUTE) });
      }).pipe(withFlagOn, withoutModel, withDefaultConfig, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the promise cursor when a commitment can't be read",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedDm({
          id: "dm-commitment",
          fromMemberId: FABIA_MEMBER_ID,
          toMemberId: BRUNO_MEMBER_ID,
          text: COMMITMENT,
          atMs: ASKED_AT,
        });
        yield* TestClock.setTime(ASKED_AT + MINUTE);
        yield* structure("dm-run-1");

        expect(yield* pairRow).toMatchObject({ promisesThroughId: null, revision: 1 });
        expect(yield* db.memberPromise.count({ where: { dmMessageId: "dm-commitment" } })).toBe(0);
      }).pipe(withFlagOn, withoutModel, withDefaultConfig, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "stores the promise the model reads from a commitment and moves the cursor past it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const asked = yield* Ref.make<ReadonlyArray<string>>([]);
        const model = answeringModel({ promise: PROMISE_ANSWER }, asked);

        yield* seedDm({
          id: "dm-commitment",
          fromMemberId: FABIA_MEMBER_ID,
          toMemberId: BRUNO_MEMBER_ID,
          text: COMMITMENT,
          atMs: ASKED_AT,
        });
        yield* TestClock.setTime(ASKED_AT + MINUTE);
        yield* structure("dm-run-1").pipe(Effect.provideService(DmTaskModel, model));

        expect(
          yield* db.memberPromise.findMany({
            where: { dmMessageId: "dm-commitment" },
            select: {
              ownerMemberId: true,
              text: true,
              dueAt: true,
              source: true,
              sourceKey: true,
              status: true,
              pairMemberAId: true,
              pairMemberBId: true,
              counterparts: { select: { memberId: true } },
            },
          }),
        ).toEqual([
          {
            ownerMemberId: FABIA_MEMBER_ID,
            text: "Send Bruno the venue shortlist",
            dueAt: new Date("2026-10-16T17:00:00.000Z"),
            source: "dm",
            sourceKey: "dm:dm-commitment:0",
            status: "open",
            pairMemberAId: BRUNO_MEMBER_ID,
            pairMemberBId: FABIA_MEMBER_ID,
            counterparts: [{ memberId: BRUNO_MEMBER_ID }],
          },
        ]);
        expect(yield* pairRow).toMatchObject({ promisesThroughId: "dm-commitment", revision: 1 });
        expect(yield* askedFor(asked, "promise")).toHaveLength(1);

        const [promiseLog] = yield* db.dmTaskLog.findMany({ where: { task: "promise" } });

        expect(promiseLog).toMatchObject({
          organizationId: REINTERSECT_ORG_ID,
          source: "dm",
          pairMemberAId: BRUNO_MEMBER_ID,
          pairMemberBId: FABIA_MEMBER_ID,
          pairStateRevision: 0,
          messageIds: ["dm-commitment"],
          promptName: "dm_extras_promise",
          outcome: "applied",
          repaired: false,
          output: PROMISE_ANSWER,
          costUsd: MODEL_CALL_COST_USD,
        });
        expect(
          yield* db.memberPromiseEvent.findMany({
            where: { kind: "created", lineMessageId: "dm-commitment" },
            select: { taskLogId: true },
          }),
        ).toStrictEqual([{ taskLogId: promiseLog?.id ?? "" }]);

        yield* TestClock.setTime(ASKED_AT + 2 * MINUTE);
        yield* structure("dm-run-2").pipe(Effect.provideService(DmTaskModel, model));

        expect(yield* db.memberPromise.count({ where: { dmMessageId: "dm-commitment" } })).toBe(1);
        expect(yield* askedFor(asked, "promise")).toHaveLength(1);
      }).pipe(withFlagOn, withDefaultConfig, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "marks the pair Agreed once the model confirms what the rules found, and asks only once",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const asked = yield* Ref.make<ReadonlyArray<string>>([]);
        const model = answeringModel({ settled: SETTLED_ANSWER }, asked);

        yield* seedDm({
          id: "dm-proposal",
          fromMemberId: BRUNO_MEMBER_ID,
          toMemberId: FABIA_MEMBER_ID,
          text: PROPOSAL,
          atMs: ASKED_AT,
        });
        yield* seedDm({
          id: "dm-accept",
          fromMemberId: FABIA_MEMBER_ID,
          toMemberId: BRUNO_MEMBER_ID,
          text: "sounds good",
          atMs: ASKED_AT + MINUTE,
        });
        yield* TestClock.setTime(ASKED_AT + 2 * MINUTE);

        expect(
          yield* structure("dm-run-1").pipe(Effect.provideService(DmTaskModel, model)),
        ).toMatchObject({ _tag: "Structured", agreed: true });
        expect(yield* pairRow).toMatchObject({
          agreedMessageId: "dm-proposal",
          agreedStatement: STATEMENT,
          agreedEvidenceMessageIds: ["dm-proposal", "dm-accept"],
          agreedAt: new Date(ASKED_AT + 2 * MINUTE),
          agreedClearedAt: null,
          settledAskAt: new Date(ASKED_AT + 2 * MINUTE),
          settledHeardThroughAt: new Date(ASKED_AT + MINUTE),
          revision: 1,
        });
        expect(yield* askedFor(asked, "settled")).toHaveLength(1);

        const [settledLog] = yield* db.dmTaskLog.findMany({ where: { task: "settled" } });

        expect(settledLog).toMatchObject({
          source: "dm",
          pairStateRevision: 0,
          messageIds: ["dm-proposal", "dm-accept"],
          outcome: "applied",
          decision: { agreement: "agreed", proposalId: "dm-proposal" },
          confidence: null,
        });
        expect(
          yield* db.dmPairStateRun.findMany({
            select: { revision: true, source: true, settledTaskLogId: true, agreedMessageId: true },
          }),
        ).toStrictEqual([
          {
            revision: 1,
            source: "machine",
            settledTaskLogId: settledLog?.id ?? null,
            agreedMessageId: "dm-proposal",
          },
        ]);

        yield* TestClock.setTime(ASKED_AT + 10 * MINUTE);
        yield* structure("dm-run-2").pipe(Effect.provideService(DmTaskModel, model));

        expect(yield* pairRow).toMatchObject({
          agreedMessageId: "dm-proposal",
          agreedAt: new Date(ASKED_AT + 2 * MINUTE),
          revision: 2,
        });
        expect(yield* askedFor(asked, "settled")).toHaveLength(1);
      }).pipe(withFlagOn, withDefaultConfig, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves the pair unmarked when the model says nothing was agreed",
    () =>
      Effect.gen(function* () {
        const asked = yield* Ref.make<ReadonlyArray<string>>([]);
        const model = answeringModel({ settled: { proposals: [] } }, asked);

        yield* seedDm({
          id: "dm-proposal",
          fromMemberId: BRUNO_MEMBER_ID,
          toMemberId: FABIA_MEMBER_ID,
          text: PROPOSAL,
          atMs: ASKED_AT,
        });
        yield* seedDm({
          id: "dm-accept",
          fromMemberId: FABIA_MEMBER_ID,
          toMemberId: BRUNO_MEMBER_ID,
          text: "sounds good",
          atMs: ASKED_AT + MINUTE,
        });
        yield* TestClock.setTime(ASKED_AT + 2 * MINUTE);

        expect(
          yield* structure("dm-run-1").pipe(Effect.provideService(DmTaskModel, model)),
        ).toMatchObject({ _tag: "Structured", agreed: false });
        expect(yield* pairRow).toMatchObject({
          agreedMessageId: null,
          agreedAt: null,
          settledAskAt: new Date(ASKED_AT + 2 * MINUTE),
          settledHeardThroughAt: new Date(ASKED_AT + MINUTE),
        });
        expect(yield* askedFor(asked, "settled")).toHaveLength(1);
      }).pipe(withFlagOn, withDefaultConfig, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "skips a pair with no messages",
    () =>
      Effect.gen(function* () {
        expect(yield* structure("dm-run-empty")).toStrictEqual({
          _tag: "Skipped",
          reason: "no_messages",
        });
        expect(yield* pairRow).toBeNull();
      }).pipe(withFlagOn, withoutModel, withDefaultConfig, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "skips a key that isn't a sorted pair of members",
    () =>
      Effect.gen(function* () {
        expect(
          yield* runDmStructuring({
            pairKey: `${FABIA_MEMBER_ID}:${BRUNO_MEMBER_ID}`,
            requestKey: "dm-run-unsorted",
          }),
        ).toStrictEqual({ _tag: "Skipped", reason: "missing_members" });
      }).pipe(withFlagOn, withoutModel, withDefaultConfig, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "skips while the circle chat flag is off",
    () =>
      Effect.gen(function* () {
        yield* askFabia;

        expect(
          yield* structure("dm-run-flag-off").pipe(withConfig([["IN_PLAYWRIGHT", "true"]])),
        ).toStrictEqual({ _tag: "Skipped", reason: "flag_off" });
        expect(yield* pairRow).toBeNull();
        expect(yield* dmItemsFor(FABIA_MEMBER_ID)).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "skips while structuring is shadow-only",
    () =>
      Effect.gen(function* () {
        yield* askFabia;

        expect(
          yield* structure("dm-run-shadow").pipe(
            withConfig([["STRUCTURING_VISIBILITY", "shadow"]]),
          ),
        ).toStrictEqual({ _tag: "Skipped", reason: "shadow" });
        expect(yield* pairRow).toBeNull();
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
