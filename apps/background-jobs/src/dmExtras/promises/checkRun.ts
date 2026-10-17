import type { DmTaskLogOutcome } from "@reintersect/database/generatedClient";
import type { PromiseCheckJob } from "#dmExtras/scheduling";
import type { PromiseReading } from "./check.ts";
import type { PromiseCheckAnswer } from "./checkPrompt.ts";
import type { CheckedPromiseRow } from "./checkScope.ts";
import type { PromiseCheckVerdict } from "./checkVerdict.ts";
import { PrismaService } from "@reintersect/database";
import { CIRCLE_CHAT_FLAG } from "@reintersect/effect/schema/circleChat";
import { Cause, Clock, Effect, Match, Option } from "effect";
import {
  DM_EXTRAS_NOTIFY_OPTIONS,
  PROMISE_CHECK_JOB,
  PROMISE_CHECK_TIMEOUT,
} from "#dmExtras/constants";
import { settleDmTask, UNSCOPED_DM_TASK } from "#dmExtras/taskLog";
import { Notifications } from "#exports/services/notifications";
import { evaluateOrganizationFlag } from "#memory/flag";
import { readPromise } from "./check.ts";
import { applyPromiseCheck } from "./checkApply.ts";
import { promiseOwnerSubject, touchPromiseCheck } from "./checkRecord.ts";
import { loadCheckedPromise, loadPromiseCheckScope } from "./checkScope.ts";

type RereadOutcome = "applied" | "stood" | "nothing_new" | "under_cutoff" | "invalid" | "failed";

type RereadVerdict = "stands" | "moved" | "closed" | "done" | "not_a_promise";

interface Reread {
  readonly outcome: RereadOutcome;
  readonly verdict: RereadVerdict;
  readonly messages: number;
}

const verdictName = (verdict: PromiseCheckVerdict): RereadVerdict =>
  Match.value(verdict).pipe(
    Match.tag("Stands", () => "stands" as const),
    Match.tag("Moved", () => "moved" as const),
    Match.tag("Closed", () => "closed" as const),
    Match.tag("Done", () => "done" as const),
    Match.tag("NotPromise", () => "not_a_promise" as const),
    Match.exhaustive,
  );

const STANDS: PromiseCheckVerdict = { _tag: "Stands", ignored: Option.none() };

const unappliedOutcome = (reading: PromiseReading) =>
  Match.value(reading).pipe(
    Match.tag("Invalid", (): RereadOutcome => "invalid"),
    Match.tag(
      "Judged",
      ({ verdict }): RereadOutcome =>
        verdict._tag === "Stands" && Option.isSome(verdict.ignored) ? "under_cutoff" : "stood",
    ),
    Match.exhaustive,
  );

const wasUndone = ({ check }: CheckedPromiseRow) =>
  check !== null &&
  (check.undoneAt !== null || check.verdict === "done" || check.verdict === "notPromise");

interface RereadOptions {
  readonly promise: CheckedPromiseRow;
  readonly checkKey: string;
  readonly nowMs: number;
}

const reread = Effect.fn("dmExtras.promises.reread")(function* ({
  promise,
  checkKey,
  nowMs,
}: RereadOptions) {
  const untouched = (outcome: RereadOutcome, messages: number) =>
    touchPromiseCheck({
      promiseId: promise.id,
      checkKey,
      readThroughAt: promise.createdAt,
      nowMs,
    }).pipe(Effect.as<Reread>({ outcome, verdict: "stands", messages }));
  const scope = yield* loadPromiseCheckScope({ promise, nowMs });

  if (Option.isNone(scope)) return yield* untouched("nothing_new", 0);

  const { input, readThroughAt } = scope.value;
  const nothingNew = Option.exists(
    Option.fromNullable(promise.check),
    (last) => last.messageCount > 0 && readThroughAt.getTime() <= last.readThroughAt.getTime(),
  );

  if (nothingNew) return yield* untouched("nothing_new", input.messages.length);

  const reading = yield* readPromise({
    input,
    organizationId: promise.organizationId,
    requestKey: `${PROMISE_CHECK_JOB}-${promise.id}-${checkKey}`,
    scope: {
      ...UNSCOPED_DM_TASK,
      pairMemberAId: promise.pairMemberAId,
      pairMemberBId: promise.pairMemberBId,
      teamId: promise.teamId,
      callId: promise.callId,
      promiseId: promise.id,
    },
  }).pipe(Effect.timeout(PROMISE_CHECK_TIMEOUT));
  const verdict = reading._tag === "Judged" ? reading.verdict : STANDS;
  const answer =
    reading._tag === "Judged" ? Option.some(reading.answer) : Option.none<PromiseCheckAnswer>();
  const applied = yield* applyPromiseCheck({
    promise,
    scope: scope.value,
    verdict,
    answer,
    checkKey,
    taskLogId: reading.logId,
    nowMs,
  });
  const rereadOutcome = applied ? "applied" : unappliedOutcome(reading);

  yield* settleDmTask({
    logId: reading.logId,
    outcome: Match.value(rereadOutcome).pipe(
      Match.when("under_cutoff", (): DmTaskLogOutcome => "belowCutoff"),
      Match.when(
        "stood",
        (): DmTaskLogOutcome =>
          Option.exists(answer, (said) => said.verdict === "stands") ? "applied" : "skipped",
      ),
      Match.orElse((): DmTaskLogOutcome => "applied"),
    ),
    decision: {
      verdict: applied ? verdictName(verdict) : "stands",
      modelVerdict: Option.getOrNull(Option.map(answer, (said) => said.verdict)),
      applied,
    },
  });

  return {
    outcome: rereadOutcome,
    verdict: applied ? verdictName(verdict) : "stands",
    messages: input.messages.length,
  } satisfies Reread;
});

const recheck = Effect.fn("dmExtras.promises.recheck")(function* ({
  promiseId,
  phase,
  dueAt,
  checkKey,
}: PromiseCheckJob) {
  const nowMs = yield* Clock.currentTimeMillis;

  const promise = yield* loadCheckedPromise(promiseId);

  if (promise === null || promise.status !== "open") return;
  if ((promise.dueAt?.getTime() ?? null) !== dueAt) return;
  if (promise.check?.checkKey === checkKey || wasUndone(promise)) return;

  const untouched = touchPromiseCheck({
    promiseId,
    checkKey,
    readThroughAt: promise.createdAt,
    nowMs,
  });
  const enabled = yield* evaluateOrganizationFlag({
    flag: CIRCLE_CHAT_FLAG,
    organizationId: promise.organizationId,
  });

  if (!enabled) return yield* untouched;

  const { outcome, verdict, messages } = yield* reread({ promise, checkKey, nowMs }).pipe(
    Effect.catchAllCause((cause) =>
      Effect.logWarning("A promise re-read failed, so the promise stands", {
        promiseId,
        phase,
        cause: Cause.pretty(cause),
      }).pipe(
        Effect.zipRight(Effect.ignore(untouched)),
        Effect.as<Reread>({ outcome: "failed", verdict: "stands", messages: 0 }),
      ),
    ),
  );

  yield* Effect.annotateCurrentSpan({
    "promise_check.phase": phase,
    "promise_check.outcome": outcome,
    "promise_check.verdict": verdict,
    "promise_check.messages": messages,
  });

  if (phase === "idle" && outcome === "nothing_new") return;

  const subject = yield* promiseOwnerSubject(promise);

  yield* Effect.transposeMapOption(subject, (owner) =>
    owner.capture("promise_rechecked", {
      promise_id: promiseId,
      source: promise.source,
      phase,
      verdict,
      outcome,
      messages,
    }),
  );
});

export const checkPromise = Effect.fn("dmExtras.promises.check")(function* (
  options: PromiseCheckJob,
) {
  const db = yield* PrismaService;
  const notify = yield* Notifications;

  const { promiseId, phase, dueAt } = options;

  yield* recheck(options).pipe(
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Couldn't re-read a promise before its notice, so the notice goes out", {
        promiseId,
        phase,
        cause: Cause.pretty(cause),
      }),
    ),
  );

  if (phase === "idle" || dueAt === null) return;

  const stillDue = yield* db.memberPromise
    .findUnique({ where: { id: promiseId }, select: { status: true, dueAt: true } })
    .pipe(
      Effect.map(
        (current) =>
          current !== null && current.status === "open" && current.dueAt?.getTime() === dueAt,
      ),
      Effect.catchAllCause(() => Effect.succeed(true)),
    );

  if (!stillDue) return;

  yield* notify("promise-due", {
    payload: { promiseId, overdue: phase === "overdue", dueAt },
    idempotencyKey: `${promiseId}-${phase}-${dueAt}`,
    ...DM_EXTRAS_NOTIFY_OPTIONS,
  });
});
