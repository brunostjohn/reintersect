import type { PromiseCheckPhase } from "#dmExtras/scheduling";
import type { DmModelRequest, DmModelResponse } from "#dmExtras/types";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { PosthogTest, RedisTestLayer } from "@reintersect/effect/test";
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
} from "effect";
import { DmExtrasActivitySourcesLive } from "#dmExtras/activitySources";
import { PROMISE_CHECK_JOB } from "#dmExtras/constants";
import { DmTaskModel } from "#dmExtras/model";
import { DmExtrasSchedulingLive } from "#dmExtras/schedulingLive";
import { CheckPromise } from "#jobs/checkPromise";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { NotificationsTest, NotificationsTestLayer } from "#testFixtures/notifications";
import { checkPromise } from "./checkRun.ts";
import { promiseSourceKey, writePromises } from "./write.ts";

export const SAID_AT = Date.parse("2026-10-12T09:00:00.000Z");

export const MINUTE = Duration.toMillis(Duration.minutes(1));

export const HOUR = Duration.toMillis(Duration.hours(1));

export const FRIDAY = new Date("2026-10-16T17:00:00.000Z");

export const MONDAY = new Date("2026-10-19T17:00:00.000Z");

export const NOW = FRIDAY.getTime() - 2 * HOUR;

const Databases = createAllDbsLayer({ seed: true });

const testLayer = Layer.mergeAll(
  Databases,
  RedisTestLayer,
  AiObservabilityDisabled,
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(FetchHttpClient.layer),
  ),
  NotificationsTestLayer,
  BackgroundJobsTestLayer,
  DmExtrasSchedulingLive.pipe(Layer.provide(BackgroundJobsTestLayer)),
  DmExtrasActivitySourcesLive.pipe(Layer.provide(Databases)),
  Layer.succeed(CircleChatFlag, CircleChatFlag.of({ isEnabled: () => Effect.succeed(true) })),
);

export const inWorker =
  (config: ReadonlyArray<readonly [string, string]> = []) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.locally(MemoryFeatureGateOverride, true),
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map(config))),
      Effect.provide(testLayer),
    );

export interface Line {
  readonly id: string;
  readonly fromMemberId: string;
  readonly text: string;
  readonly minute: number;
}

export const say = Effect.fn("test.say")(function* ({ id, fromMemberId, text, minute }: Line) {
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
});

export const ASK: Line = {
  id: "dm-ask",
  fromMemberId: BRUNO_MEMBER_ID,
  text: "Can you send me the venue shortlist?",
  minute: 0,
};

export const COMMITMENT: Line = {
  id: "dm-commitment",
  fromMemberId: FABIA_MEMBER_ID,
  text: "I'll send you the venue shortlist by Friday",
  minute: 1,
};

export const CHANGE: Line = {
  id: "dm-change",
  fromMemberId: FABIA_MEMBER_ID,
  text: "actually I can't do Friday, Monday instead",
  minute: 5,
};

export const TAKE_BACK: Line = {
  id: "dm-take-back",
  fromMemberId: FABIA_MEMBER_ID,
  text: "sorry, scratch that, I can't after all",
  minute: 5,
};

export const RELEASE: Line = {
  id: "dm-release",
  fromMemberId: BRUNO_MEMBER_ID,
  text: "no need any more, found it",
  minute: 5,
};

export const SENT: Line = {
  id: "dm-sent",
  fromMemberId: FABIA_MEMBER_ID,
  text: "sent, it's in your inbox",
  minute: 5,
};

export const THANKS: Line = {
  id: "dm-thanks",
  fromMemberId: BRUNO_MEMBER_ID,
  text: "got it, thanks",
  minute: 6,
};

interface DmPromiseSeed {
  readonly line: Line;
  readonly dueAt: Option.Option<Date>;
}

export const writeDmPromise = Effect.fn("test.writeDmPromise")(function* ({
  line,
  dueAt,
}: DmPromiseSeed) {
  const [created] = yield* writePromises([
    {
      organizationId: REINTERSECT_ORG_ID,
      ownerMemberId: FABIA_MEMBER_ID,
      counterpartMemberIds: [BRUNO_MEMBER_ID],
      text: "Send Bruno the venue shortlist",
      dueAt,
      source: "dm",
      sourceKey: promiseSourceKey("dm", line.id, 0),
      dmMessageId: line.id,
      chatMessageId: null,
      callId: null,
      teamId: null,
      postId: null,
      pairMemberAId: BRUNO_MEMBER_ID,
      pairMemberBId: FABIA_MEMBER_ID,
      confidence: 0.92,
      probable: false,
      taskLogId: null,
    },
  ]);

  return created?.id ?? "";
});

export const seedPromise = Effect.fn("test.seedPromise")(function* (dueAt: Option.Option<Date>) {
  yield* say(ASK);
  yield* say(COMMITMENT);

  return yield* writeDmPromise({ line: COMMITMENT, dueAt });
});

export const verdict = (overrides: Readonly<Record<string, unknown>> = {}) => ({
  verdict: "stands",
  evidenceMessageId: null,
  text: null,
  due: null,
  kind: null,
  confidence: 0.95,
  ...overrides,
});

export const doneOn = (line: Line, confidence = 0.9) =>
  verdict({ verdict: "done", evidenceMessageId: line.id, confidence });

export const movedTo = (line: Line) =>
  verdict({
    verdict: "moved",
    evidenceMessageId: line.id,
    text: "Send Bruno the venue shortlist",
    due: { date: "2026-10-19", time: "17:00" },
    confidence: 0.9,
  });

interface CheckOptions {
  readonly promiseId: string;
  readonly phase: PromiseCheckPhase;
  readonly dueAt: number | null;
  readonly answers: ReadonlyArray<unknown>;
  readonly day?: string;
}

const checkKeyOf = ({ phase, dueAt, day = "2026-10-12" }: CheckOptions) =>
  dueAt === null ? `idle:${day}` : `${dueAt}:${phase}`;

export const startScript = Effect.gen(function* () {
  const script = yield* Ref.make<ReadonlyArray<unknown>>([]);
  const prompts = yield* Ref.make<ReadonlyArray<string>>([]);

  const model = DmTaskModel.of({
    generate: <A, I extends Record<string, unknown>>({ prompt, schema }: DmModelRequest<A, I>) =>
      Effect.gen(function* () {
        yield* Ref.update(prompts, Array.append(prompt));

        const next = yield* Ref.modify(
          script,
          (answers) => [Array.head(answers), Array.drop(answers, 1)] as const,
        );

        return {
          value: Option.flatMap(next, Schema.decodeUnknownOption(schema)),
          costUsd: Option.some(0.002),
        } satisfies DmModelResponse<A>;
      }),
  });

  return {
    prompts: Ref.get(prompts),
    runQueued: (queued: unknown, answers: ReadonlyArray<unknown>) =>
      Ref.set(script, answers).pipe(
        Effect.zipRight(Schema.decodeUnknown(CheckPromise.payload)(queued)),
        Effect.flatMap(checkPromise),
        Effect.provideService(DmTaskModel, model),
      ),
    check: (options: CheckOptions) =>
      Ref.set(script, options.answers).pipe(
        Effect.zipRight(
          checkPromise({
            promiseId: options.promiseId,
            phase: options.phase,
            dueAt: options.dueAt,
            checkKey: checkKeyOf(options),
          }),
        ),
        Effect.provideService(DmTaskModel, model),
      ),
  };
});

export const dueCheck = (promiseId: string, answers: ReadonlyArray<unknown>): CheckOptions => ({
  promiseId,
  phase: "due",
  dueAt: FRIDAY.getTime(),
  answers,
});

export const dueNotice = (promiseId: string) => ({
  payload: { promiseId, overdue: false, dueAt: FRIDAY.getTime() },
  idempotencyKey: `${promiseId}-due-${FRIDAY.getTime()}`,
});

export const queuedChecks = Effect.map(
  Effect.flatMap(BackgroundJobsTest, ({ getScheduledJobs }) => getScheduledJobs),
  (jobs) =>
    Array.map(
      Array.filter(jobs, ({ jobId }) => jobId === PROMISE_CHECK_JOB),
      ({ payload, idempotencyKey }) => ({ payload, idempotencyKey }),
    ),
);

export const notices = Effect.map(
  Effect.flatMap(NotificationsTest, ({ getScheduledNotifications }) => getScheduledNotifications),
  (scheduled) =>
    Array.map(
      Array.filter(scheduled, ({ id }) => id === "promise-due"),
      ({ payload, idempotencyKey }) => ({ payload, idempotencyKey }),
    ),
);

export const promiseRow = (id: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberPromise.findUniqueOrThrow({
      where: { id },
      select: {
        status: true,
        text: true,
        dueAt: true,
        source: true,
        sourceKey: true,
        dmMessageId: true,
        statusChangedAt: true,
        statusChangedById: true,
        closedEvidenceSource: true,
        closedEvidenceMessageId: true,
        closedKind: true,
        movedFromDueAt: true,
        movedAt: true,
        dueNotifiedAt: true,
      },
    }),
  );

export const checkRow = (promiseId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberPromiseCheck.findUnique({
      where: { promiseId },
      select: {
        checkKey: true,
        verdict: true,
        modelVerdict: true,
        kind: true,
        confidence: true,
        evidenceKey: true,
        evidenceByMemberId: true,
        readThroughAt: true,
        messageCount: true,
        undoneAt: true,
      },
    }),
  );

export const checkRuns = (promiseId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberPromiseCheckRun.findMany({
      where: { promiseId },
      orderBy: { createdAt: "asc" },
      select: {
        checkKey: true,
        verdict: true,
        modelVerdict: true,
        confidence: true,
        evidenceMessageId: true,
        taskLogId: true,
      },
    }),
  );

export const taskLogs = (promiseId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.dmTaskLog.findMany({
      where: { promiseId },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        task: true,
        provider: true,
        firstOutput: true,
        repaired: true,
        outcome: true,
        decision: true,
        confidence: true,
      },
    }),
  );

export const revisions = (promiseId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberPromiseRevision.findMany({
      where: { promiseId },
      orderBy: { createdAt: "asc" },
      select: { kind: true, changeKey: true, byMemberId: true },
    }),
  );

export const captured = (name: string) =>
  Effect.map(
    Effect.flatMap(PosthogTest, ({ getCapturedEvents }) => getCapturedEvents),
    (events) =>
      Array.map(
        Array.filter(events, ({ event }) => event === name),
        ({ properties }) => properties,
      ),
  );
