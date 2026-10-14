import { describe, expect, it } from "@effect/vitest";
import { promiseClientMutators } from "@reintersect/zero/mutations";
import { FABIA_CTX, runMutator } from "@reintersect/zero/test";
import { Effect, Option, TestClock } from "effect";
import { queuePromiseChecks } from "#dmExtras/sweep";
import {
  doneOn,
  dueNotice,
  FRIDAY,
  inWorker,
  MINUTE,
  NOW,
  notices,
  promiseRow,
  queuedChecks,
  SENT,
  say,
  seedPromise,
  startScript,
} from "./checkRunTestFixtures.ts";

describe("Undo on a promise Reintersect marked done before it was due", () => {
  it.effect(
    "queues a fresh check for the same due time, and the notice goes out once",
    () =>
      Effect.gen(function* () {
        const promiseId = yield* seedPromise(Option.some(FRIDAY));
        const { runQueued, prompts } = yield* startScript;

        yield* say(SENT);
        yield* TestClock.setTime(NOW);

        expect(yield* queuePromiseChecks(NOW)).toStrictEqual({ due: 1, overdue: 0, idle: 0 });

        const [first] = yield* queuedChecks;

        yield* runQueued(first?.payload, [doneOn(SENT)]);

        expect(yield* notices).toStrictEqual([]);
        expect(yield* promiseRow(promiseId)).toMatchObject({
          status: "done",
          statusChangedById: "reintersect",
          closedEvidenceSource: "dm",
          closedEvidenceMessageId: SENT.id,
        });

        yield* runMutator(promiseClientMutators.reopen, {
          args: { id: promiseId },
          ctx: FABIA_CTX,
        });

        expect(yield* promiseRow(promiseId)).toMatchObject({
          status: "open",
          statusChangedById: null,
          closedEvidenceSource: null,
          closedEvidenceMessageId: null,
          closedKind: null,
          dueNotifiedAt: null,
        });
        expect(yield* queuePromiseChecks(NOW + MINUTE)).toStrictEqual({
          due: 1,
          overdue: 0,
          idle: 0,
        });

        const [, second] = yield* queuedChecks;

        expect(second?.payload).toMatchObject({
          promiseId,
          phase: "due",
          dueAt: FRIDAY.getTime(),
        });
        expect(second?.idempotencyKey).not.toBe(first?.idempotencyKey);

        yield* runQueued(second?.payload, [doneOn(SENT)]);

        expect(yield* prompts).toHaveLength(1);
        expect(yield* notices).toStrictEqual([dueNotice(promiseId)]);
        expect(yield* promiseRow(promiseId)).toMatchObject({ status: "open" });
        expect(yield* queuePromiseChecks(NOW + 2 * MINUTE)).toStrictEqual({
          due: 0,
          overdue: 0,
          idle: 0,
        });
        expect(yield* queuedChecks).toHaveLength(2);
      }).pipe(inWorker()),
    { timeout: 60_000 },
  );
});
