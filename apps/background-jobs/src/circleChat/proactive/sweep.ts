import type { CircleAgentLevel } from "@reintersect/effect/schema";
import type { ProactiveTaskOutcome } from "./budgets.ts";
import type { ProactiveCandidate } from "./candidate.ts";
import type { LevelPolicy, SweepCandidate } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Duration, Effect, HashMap, HashSet, Option, Schema } from "effect";
import { SWEEP_SCHEDULE_CONCURRENCY } from "#circleChat/periodicJobs";
import { CircleChatPeriodicScheduling } from "#circleChat/periodicScheduling";
import { openCircles } from "#circleChat/place/circle";
import { ProactiveTaskOutcomeSchema } from "./budgets.ts";
import { proactiveCandidateKey } from "./detectionLog.ts";
import { policyFor } from "./levels.ts";
import { stuckCandidates, unansweredCandidates } from "./sweepCandidates.ts";

export const PROACTIVE_SWEEP_RETRY = Duration.hours(1);

const waitFor = (candidate: ProactiveCandidate, policy: LevelPolicy) =>
  candidate._tag === "stuck" ? policy.stuckNudge : Option.some(policy.whoKnowsDelay);

interface DueOptions {
  readonly entry: SweepCandidate;
  readonly level: CircleAgentLevel;
  readonly nowMs: number;
}

const isDue = ({ entry, level, nowMs }: DueOptions) =>
  Option.exists(
    Option.flatMap(policyFor(level), (policy) => waitFor(entry.candidate, policy)),
    (wait) => entry.sinceMs <= nowMs - Duration.toMillis(wait),
  );

const LookedVerdictSchema = Schema.Struct({ verdict: ProactiveTaskOutcomeSchema });

const RETRYABLE_VERDICTS: ReadonlyArray<ProactiveTaskOutcome> = ["budget", "voice"];

interface LookedAtOptions {
  readonly requestKeys: ReadonlyArray<string>;
  readonly nowMs: number;
}

const lookedAt = Effect.fn("circleChat.proactive.sweep.lookedAt")(function* ({
  requestKeys,
  nowMs,
}: LookedAtOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(requestKeys)) return HashSet.empty<string>();

  const rows = yield* db.circleTaskLog.findMany({
    where: { task: "ambient", pass: "sweep", requestKey: { in: [...requestKeys] } },
    select: { requestKey: true, output: true, createdAt: true },
  });
  const retryFrom = nowMs - Duration.toMillis(PROACTIVE_SWEEP_RETRY);
  const settled = Array.filter(
    rows,
    ({ output, createdAt }) =>
      createdAt.getTime() > retryFrom ||
      !Option.exists(Schema.decodeUnknownOption(LookedVerdictSchema)(output), ({ verdict }) =>
        Array.contains(RETRYABLE_VERDICTS, verdict),
      ),
  );

  return HashSet.fromIterable(Array.map(settled, ({ requestKey }) => requestKey));
});

const sweepJobKey = (requestKey: string, nowMs: number) =>
  `${requestKey}-${Math.floor(nowMs / Duration.toMillis(PROACTIVE_SWEEP_RETRY))}`;

export const sweepProactiveCandidates = Effect.fn("circleChat.proactive.sweep")(function* (
  nowMs: number,
) {
  const scheduling = yield* CircleChatPeriodicScheduling;

  const [stuck, unanswered] = yield* Effect.all(
    [stuckCandidates(nowMs), unansweredCandidates(nowMs)],
    { concurrency: 2 },
  );
  const found = [...stuck, ...unanswered];
  const circles = yield* openCircles(
    Array.map(found, ({ teamId }) => teamId),
    { work: "local" },
  );
  const levels = HashMap.fromIterable(
    Array.map(circles, ({ teamId, level }) => [teamId, level] as const),
  );
  const due = Array.filterMap(found, (entry) =>
    Option.map(
      Option.filter(HashMap.get(levels, entry.teamId), (level) => isDue({ entry, level, nowMs })),
      () => ({ ...entry, requestKey: proactiveCandidateKey(entry.candidate, nowMs) }),
    ),
  );
  const seen = yield* lookedAt({
    requestKeys: Array.map(due, ({ requestKey }) => requestKey),
    nowMs,
  });
  const fresh = Array.filter(due, ({ requestKey }) => !HashSet.has(seen, requestKey));

  yield* Effect.forEach(
    fresh,
    ({ teamId, requestKey, candidate }) =>
      scheduling.proactiveCheck({ teamId, requestKey: sweepJobKey(requestKey, nowMs), candidate }),
    { concurrency: SWEEP_SCHEDULE_CONCURRENCY, discard: true },
  );
  yield* Effect.annotateCurrentSpan({
    "circle_chat.proactive.sweep_found": found.length,
    "circle_chat.proactive.sweep_due": due.length,
    "circle_chat.proactive.sweep_scheduled": fresh.length,
  });

  return fresh.length;
});
