import { describe, expect, it } from "@effect/vitest";
import { FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { Effect, Option, TestClock } from "effect";
import { DmTaskModel } from "#dmExtras/model";
import { checkPromise } from "./checkRun.ts";
import {
  ASK,
  captured,
  checkRow,
  checkRuns,
  doneOn,
  dueCheck,
  dueNotice,
  FRIDAY,
  inWorker,
  NOW,
  notices,
  promiseRow,
  SENT,
  say,
  seedPromise,
  startScript,
  taskLogs,
  verdict,
} from "./checkRunTestFixtures.ts";

const overdueNotice = (promiseId: string) => ({
  payload: { promiseId, overdue: true, dueAt: FRIDAY.getTime() },
  idempotencyKey: `${promiseId}-overdue-${FRIDAY.getTime()}`,
});

const stillOpenAndTold = (promiseId: string) =>
  Effect.gen(function* () {
    expect(yield* notices).toStrictEqual([dueNotice(promiseId)]);
    expect(yield* promiseRow(promiseId)).toMatchObject({
      status: "open",
      dueAt: FRIDAY,
      statusChangedById: null,
    });
  });

describe("a re-read that can't be trusted lets the promise stand and the notice fire", () => {
  it.effect(
    "when the model call fails",
    () =>
      Effect.gen(function* () {
        const promiseId = yield* seedPromise(Option.some(FRIDAY));

        yield* TestClock.setTime(NOW);
        yield* checkPromise({
          promiseId,
          phase: "due",
          dueAt: FRIDAY.getTime(),
          checkKey: `${FRIDAY.getTime()}:due`,
        }).pipe(
          Effect.provideService(
            DmTaskModel,
            DmTaskModel.of({ generate: () => Effect.die(new Error("model down")) }),
          ),
        );

        yield* stillOpenAndTold(promiseId);
        expect(yield* checkRow(promiseId)).toMatchObject({
          checkKey: `${FRIDAY.getTime()}:due`,
          verdict: "stands",
          messageCount: 0,
        });
        expect(yield* captured("promise_rechecked")).toStrictEqual([
          expect.objectContaining({ verdict: "stands", outcome: "failed", messages: 0 }),
        ]);
        expect(yield* taskLogs(promiseId)).toMatchObject([
          { task: "promise_check", provider: "none", outcome: "failed" },
        ]);
      }).pipe(inWorker()),
    { timeout: 60_000 },
  );

  it.effect(
    "when the answer is still malformed after the one repair",
    () =>
      Effect.gen(function* () {
        const promiseId = yield* seedPromise(Option.some(FRIDAY));
        const { check, prompts } = yield* startScript;

        yield* TestClock.setTime(NOW);
        yield* check(dueCheck(promiseId, [{ verdict: "maybe" }, { verdict: "maybe" }]));

        yield* stillOpenAndTold(promiseId);
        expect(yield* prompts).toHaveLength(2);
        expect(yield* checkRow(promiseId)).toMatchObject({ verdict: "stands", messageCount: 2 });
        expect(yield* captured("promise_rechecked")).toStrictEqual([
          expect.objectContaining({ verdict: "stands", outcome: "invalid", messages: 2 }),
        ]);
        expect(yield* taskLogs(promiseId)).toMatchObject([
          { task: "promise_check", firstOutput: null, repaired: true, outcome: "repairFailed" },
        ]);
      }).pipe(inWorker()),
    { timeout: 60_000 },
  );

  it.effect(
    "when the answer still cites a line nobody may act on after the repair",
    () =>
      Effect.gen(function* () {
        const promiseId = yield* seedPromise(Option.some(FRIDAY));
        const { check, prompts } = yield* startScript;

        yield* say(SENT);
        yield* TestClock.setTime(NOW);
        yield* check(dueCheck(promiseId, [doneOn(ASK), doneOn(ASK)]));

        const [, repair] = yield* prompts;

        yield* stillOpenAndTold(promiseId);
        expect(repair).toContain("must be a message said after the promise's own line");
        expect(yield* captured("promise_rechecked")).toStrictEqual([
          expect.objectContaining({ verdict: "stands", outcome: "invalid" }),
        ]);
      }).pipe(inWorker()),
    { timeout: 60_000 },
  );

  it.effect(
    "when the verdict is under its cut-off",
    () =>
      Effect.gen(function* () {
        const promiseId = yield* seedPromise(Option.some(FRIDAY));
        const { check } = yield* startScript;

        yield* say(SENT);
        yield* TestClock.setTime(NOW);
        yield* check(dueCheck(promiseId, [doneOn(SENT, 0.8)]));

        yield* stillOpenAndTold(promiseId);
        expect(yield* checkRow(promiseId)).toMatchObject({
          verdict: "stands",
          modelVerdict: "done",
          confidence: 0.8,
          evidenceKey: `dm:${SENT.id}`,
          messageCount: 3,
        });
        expect(yield* captured("promise_rechecked")).toStrictEqual([
          expect.objectContaining({ verdict: "stands", outcome: "under_cutoff" }),
        ]);

        const [log] = yield* taskLogs(promiseId);

        expect(log).toMatchObject({
          task: "promise_check",
          outcome: "belowCutoff",
          confidence: 0.8,
          decision: { verdict: "stands", modelVerdict: "done", applied: false },
        });
        expect(yield* checkRuns(promiseId)).toStrictEqual([
          {
            checkKey: `${FRIDAY.getTime()}:due`,
            verdict: "stands",
            modelVerdict: "done",
            confidence: 0.8,
            evidenceMessageId: SENT.id,
            taskLogId: log?.id ?? "",
          },
        ]);
        expect(yield* captured("promise_done")).toStrictEqual([]);
      }).pipe(inWorker()),
    { timeout: 60_000 },
  );

  it.effect(
    "when circle chat is off for the workspace, without a model call",
    () =>
      Effect.gen(function* () {
        const promiseId = yield* seedPromise(Option.some(FRIDAY));
        const { check, prompts } = yield* startScript;

        yield* say(SENT);
        yield* TestClock.setTime(NOW);
        yield* check(dueCheck(promiseId, [doneOn(SENT)]));

        yield* stillOpenAndTold(promiseId);
        expect(yield* prompts).toStrictEqual([]);
        expect(yield* captured("promise_rechecked")).toStrictEqual([]);
      }).pipe(inWorker([["IN_PLAYWRIGHT", "true"]])),
    { timeout: 60_000 },
  );

  it.effect(
    "when someone already undid what Reintersect decided, without a model call",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const promiseId = yield* seedPromise(Option.some(FRIDAY));
        const { check, prompts } = yield* startScript;

        yield* say(SENT);
        yield* db.memberPromiseCheck.create({
          data: {
            promiseId,
            checkKey: "idle:2026-10-13",
            verdict: "done",
            readThroughAt: new Date(NOW),
            messageCount: 3,
            undoneAt: new Date(NOW),
            undoneById: FABIA_MEMBER_ID,
            extractorVersion: "test",
            checkedAt: new Date(NOW),
          },
        });
        yield* TestClock.setTime(NOW);
        yield* check(dueCheck(promiseId, [doneOn(SENT)]));

        yield* stillOpenAndTold(promiseId);
        expect(yield* prompts).toStrictEqual([]);
        expect(yield* checkRow(promiseId)).toMatchObject({
          checkKey: "idle:2026-10-13",
          verdict: "done",
        });
      }).pipe(inWorker()),
    { timeout: 60_000 },
  );
});

describe("a later look at the same promise", () => {
  it.effect(
    "sends the overdue notice without a model call when nothing new was said",
    () =>
      Effect.gen(function* () {
        const promiseId = yield* seedPromise(Option.some(FRIDAY));
        const { check, prompts } = yield* startScript;

        yield* TestClock.setTime(NOW);
        yield* check(dueCheck(promiseId, [verdict()]));
        yield* check({ promiseId, phase: "overdue", dueAt: FRIDAY.getTime(), answers: [] });

        expect(yield* prompts).toHaveLength(1);
        expect(yield* notices).toStrictEqual([dueNotice(promiseId), overdueNotice(promiseId)]);
        expect(yield* captured("promise_rechecked")).toStrictEqual([
          expect.objectContaining({ phase: "due", outcome: "stood" }),
          expect.objectContaining({ phase: "overdue", outcome: "nothing_new", messages: 2 }),
        ]);
      }).pipe(inWorker()),
    { timeout: 60_000 },
  );

  it.effect(
    "reads again when something was said since, and closes it in place of the overdue notice",
    () =>
      Effect.gen(function* () {
        const promiseId = yield* seedPromise(Option.some(FRIDAY));
        const { check, prompts } = yield* startScript;

        yield* TestClock.setTime(NOW);
        yield* check(dueCheck(promiseId, [verdict()]));
        yield* say(SENT);
        yield* check({
          promiseId,
          phase: "overdue",
          dueAt: FRIDAY.getTime(),
          answers: [doneOn(SENT)],
        });

        expect(yield* prompts).toHaveLength(2);
        expect(yield* notices).toStrictEqual([dueNotice(promiseId)]);
        expect(yield* promiseRow(promiseId)).toMatchObject({
          status: "done",
          statusChangedById: "reintersect",
        });
      }).pipe(inWorker()),
    { timeout: 60_000 },
  );
});
