import type { DmModelRequest, DmModelResponse } from "#dmExtras/types";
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
import { DmTaskModel } from "#dmExtras/model";
import { pairFromMembers } from "#dmExtras/pair";
import { readingLinesClear } from "#dmExtras/promises/standaloneTestFixtures";
import { runDmStructuring } from "#dmExtras/run";
import { MemoryFeatureGateOverride } from "#memory/flag";

const PAIR = pairFromMembers(BRUNO_MEMBER_ID, FABIA_MEMBER_ID, REINTERSECT_ORG_ID);

const SAID_AT = Date.parse("2026-10-12T09:00:00.000Z");

const MINUTE = Duration.toMillis(Duration.minutes(1));

const FRIDAY = new Date("2026-10-16T17:00:00.000Z");

const MONDAY = new Date("2026-10-19T17:00:00.000Z");

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  RedisTestLayer,
  AiObservabilityDisabled,
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(FetchHttpClient.layer),
  ),
  Layer.succeed(CircleChatFlag, CircleChatFlag.of({ isEnabled: () => Effect.succeed(true) })),
);

interface Line {
  readonly id: string;
  readonly fromMemberId: string;
  readonly text: string;
  readonly minute: number;
}

const say = Effect.fn("test.say")(function* ({ id, fromMemberId, text, minute }: Line) {
  const db = yield* PrismaService;

  yield* db.memberChatMessage.create({
    data: {
      id,
      fromMemberId,
      toMemberId: fromMemberId === FABIA_MEMBER_ID ? BRUNO_MEMBER_ID : FABIA_MEMBER_ID,
      content: textDocument(text),
      createdAt: new Date(SAID_AT + minute * MINUTE),
    },
  });
  yield* TestClock.setTime(SAID_AT + (minute + 1) * MINUTE);
});

const COMMITMENT: Line = {
  id: "dm-commitment",
  fromMemberId: FABIA_MEMBER_ID,
  text: "I'll send you the venue shortlist by Friday",
  minute: 0,
};

const CHANGE: Line = {
  id: "dm-change",
  fromMemberId: FABIA_MEMBER_ID,
  text: "actually I can't do Friday, Monday instead",
  minute: 5,
};

const TAKE_BACK: Line = {
  id: "dm-take-back",
  fromMemberId: FABIA_MEMBER_ID,
  text: "sorry, scratch that, I can't after all",
  minute: 5,
};

const RELEASE: Line = {
  id: "dm-release",
  fromMemberId: BRUNO_MEMBER_ID,
  text: "no need any more, found it",
  minute: 5,
};

interface PromisedOptions {
  readonly key?: string;
  readonly messageId?: string;
  readonly due?: string;
  readonly replaces?: string | null;
  readonly confidence?: number;
}

const promised = ({
  key = "N1",
  messageId = COMMITMENT.id,
  due = "2026-10-16",
  replaces = null,
  confidence = 0.9,
}: PromisedOptions = {}) => ({
  key,
  messageId,
  ownerId: FABIA_MEMBER_ID,
  counterpartIds: [BRUNO_MEMBER_ID],
  text: "Send Bruno the venue shortlist",
  due: { date: due, time: "17:00" },
  confidence,
  replaces,
});

const takenBack = (messageId: string, promise: string) => ({ messageId, promise, confidence: 0.9 });

const FOUND = { promises: [promised()], withdrawals: [] };

const scriptedModel = (
  script: Ref.Ref<ReadonlyArray<unknown>>,
  prompts: Ref.Ref<ReadonlyArray<string>>,
) =>
  readingLinesClear(
    DmTaskModel.of({
      generate: <A, I extends Record<string, unknown>>({
        context,
        prompt,
        schema,
      }: DmModelRequest<A, I>) =>
        context.task === "promise"
          ? Effect.gen(function* () {
              yield* Ref.update(prompts, Array.append(prompt));

              const next = yield* Ref.modify(
                script,
                (answers) => [Array.head(answers), Array.drop(answers, 1)] as const,
              );

              return {
                value: Option.flatMap(next, Schema.decodeUnknownOption(schema)),
                costUsd: Option.some(0.002),
              } satisfies DmModelResponse<A>;
            })
          : Effect.succeed<DmModelResponse<A>>({ value: Option.none(), costUsd: Option.none() }),
    }),
  );

const startScript = Effect.gen(function* () {
  const script = yield* Ref.make<ReadonlyArray<unknown>>([]);
  const prompts = yield* Ref.make<ReadonlyArray<string>>([]);

  const model = scriptedModel(script, prompts);

  return {
    prompts: Ref.get(prompts),
    structure: (requestKey: string, answers: ReadonlyArray<unknown>) =>
      Ref.set(script, answers).pipe(
        Effect.zipRight(runDmStructuring({ pairKey: PAIR.pairKey, requestKey })),
        Effect.provideService(DmTaskModel, model),
      ),
  };
});

const promises = Effect.flatMap(PrismaService, (db) =>
  db.memberPromise.findMany({
    select: {
      id: true,
      dueAt: true,
      status: true,
      sourceKey: true,
      dmMessageId: true,
      statusChangedById: true,
    },
  }),
);

const revisionKinds = Effect.map(
  Effect.flatMap(PrismaService, (db) =>
    db.memberPromiseRevision.findMany({ select: { kind: true, byMemberId: true } }),
  ),
  Array.map(({ kind, byMemberId }) => `${kind} by ${byMemberId}`),
);

const rereadFromTheStart = Effect.flatMap(PrismaService, (db) =>
  db.dmPairState.updateMany({ data: { promisesThroughAt: null, promisesThroughId: null } }),
);

const inWorker = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(
    Effect.locally(MemoryFeatureGateOverride, true),
    Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
    Effect.provide(testLayer),
  );

describe("a promise changed by a later direct message", () => {
  it.effect(
    "re-dates the stored promise on the line that moved it, and reprocessing adds nothing",
    () =>
      Effect.gen(function* () {
        const { structure, prompts } = yield* startScript;

        yield* say(COMMITMENT);
        yield* structure("run-1", [FOUND]);
        const [stored] = yield* promises;

        yield* say(CHANGE);
        yield* structure("run-2", [
          {
            promises: [promised({ messageId: CHANGE.id, due: "2026-10-19", replaces: "P1" })],
            withdrawals: [],
          },
        ]);

        const [, second] = yield* prompts;

        expect(second).toContain("- P1: ");
        expect(second).toContain("  can change: P1");
        expect(second).not.toContain(stored?.id ?? "no promise was stored");
        expect(yield* promises).toStrictEqual([
          {
            id: stored?.id,
            dueAt: MONDAY,
            status: "open",
            sourceKey: "dm:dm-change:0",
            dmMessageId: CHANGE.id,
            statusChangedById: null,
          },
        ]);
        expect(yield* revisionKinds).toStrictEqual([`revised by ${FABIA_MEMBER_ID}`]);

        yield* rereadFromTheStart;
        yield* TestClock.adjust(MINUTE);
        yield* structure("run-3", [FOUND]);

        expect(yield* prompts).toHaveLength(3);
        expect(yield* promises).toMatchObject([{ id: stored?.id, dueAt: MONDAY }]);
        expect(yield* revisionKinds).toHaveLength(1);
      }).pipe(inWorker),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves the promise as it was when the change is under the confidence cut-off",
    () =>
      Effect.gen(function* () {
        const { structure } = yield* startScript;

        yield* say(COMMITMENT);
        yield* structure("run-1", [FOUND]);
        yield* say(CHANGE);
        yield* structure("run-2", [
          {
            promises: [
              promised({
                messageId: CHANGE.id,
                due: "2026-10-19",
                replaces: "P1",
                confidence: 0.5,
              }),
            ],
            withdrawals: [],
          },
        ]);

        expect(yield* promises).toMatchObject([
          { dueAt: FRIDAY, status: "open", sourceKey: "dm:dm-commitment:0" },
        ]);
        expect(yield* revisionKinds).toStrictEqual([]);
      }).pipe(inWorker),
    { timeout: 60_000 },
  );

  it.effect(
    "closes the promise when its owner takes it back",
    () =>
      Effect.gen(function* () {
        const { structure } = yield* startScript;

        yield* say(COMMITMENT);
        yield* structure("run-1", [FOUND]);
        yield* say(TAKE_BACK);
        yield* structure("run-2", [{ promises: [], withdrawals: [takenBack(TAKE_BACK.id, "P1")] }]);

        expect(yield* promises).toMatchObject([
          { status: "withdrawn", statusChangedById: FABIA_MEMBER_ID },
        ]);
        expect(yield* revisionKinds).toStrictEqual([`withdrawn by ${FABIA_MEMBER_ID}`]);
      }).pipe(inWorker),
    { timeout: 60_000 },
  );

  it.effect(
    "closes the promise when the person it was made to says it is no longer needed",
    () =>
      Effect.gen(function* () {
        const { structure, prompts } = yield* startScript;

        yield* say(COMMITMENT);
        yield* structure("run-1", [FOUND]);
        yield* say(RELEASE);
        yield* structure("run-2", [{ promises: [], withdrawals: [takenBack(RELEASE.id, "P1")] }]);

        expect((yield* prompts)[1]).toContain("  can release: P1");
        expect(yield* promises).toMatchObject([
          { status: "withdrawn", statusChangedById: BRUNO_MEMBER_ID },
        ]);
        expect(yield* revisionKinds).toStrictEqual([`released by ${BRUNO_MEMBER_ID}`]);
      }).pipe(inWorker),
    { timeout: 60_000 },
  );

  it.effect(
    "doesn't ask the model about a line that only eases the promise",
    () =>
      Effect.gen(function* () {
        const { structure, prompts } = yield* startScript;

        yield* say(COMMITMENT);
        yield* structure("run-1", [FOUND]);
        yield* say({ ...RELEASE, id: "dm-ease", text: "no need to rush" });
        yield* structure("run-2", []);

        expect(yield* prompts).toHaveLength(1);
        expect(yield* promises).toMatchObject([{ status: "open", dueAt: FRIDAY }]);
      }).pipe(inWorker),
    { timeout: 60_000 },
  );
});

describe("a promise changed inside the window that made it", () => {
  it.effect(
    "stores one promise with the new date when the next line re-dates it",
    () =>
      Effect.gen(function* () {
        const { structure } = yield* startScript;

        yield* say(COMMITMENT);
        yield* say(CHANGE);
        yield* structure("run-1", [
          {
            promises: [
              promised(),
              promised({ key: "N2", messageId: CHANGE.id, due: "2026-10-19", replaces: "N1" }),
            ],
            withdrawals: [],
          },
        ]);

        expect(yield* promises).toMatchObject([
          { dueAt: MONDAY, status: "open", sourceKey: "dm:dm-change:0", dmMessageId: CHANGE.id },
        ]);
      }).pipe(inWorker),
    { timeout: 60_000 },
  );

  it.effect(
    "stores nothing when the next line takes it back, or the other person releases it",
    () =>
      Effect.gen(function* () {
        const { structure } = yield* startScript;

        yield* say(COMMITMENT);
        yield* say(TAKE_BACK);
        yield* structure("run-1", [
          { promises: [promised()], withdrawals: [takenBack(TAKE_BACK.id, "N1")] },
        ]);

        expect(yield* promises).toStrictEqual([]);

        yield* say({ ...COMMITMENT, id: "dm-commitment-2", minute: 10 });
        yield* say({ ...RELEASE, minute: 11 });
        yield* structure("run-2", [
          {
            promises: [promised({ messageId: "dm-commitment-2" })],
            withdrawals: [takenBack(RELEASE.id, "N1")],
          },
        ]);

        expect(yield* promises).toStrictEqual([]);
      }).pipe(inWorker),
    { timeout: 60_000 },
  );
});
