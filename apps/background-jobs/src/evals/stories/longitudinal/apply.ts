import type { StoryWriteOrigin } from "@reintersect/story-doc";
import type { LongitudinalStatus } from "#evals/stories/longitudinal/types";
import type { StoryOpDropped, StoryPassApplied } from "#stories/write/applyTypes";
import type { StoryOp } from "#stories/write/contract";
import type { StoryWriterPassResult } from "#stories/write/loopTypes";
import { Array, DateTime, Effect, HashSet, Option } from "effect";
import { NOTHING_APPLIED, storyWriteId } from "#stories/write/apply";
import { applyByGate } from "#stories/write/applyReaders";
import { compileOp } from "#stories/write/compile";
import { decideStatus, type LockedStoryStatus, StoryStatusDecision } from "#stories/write/phase";
import { dropOf, settlePlans } from "#stories/write/settle";
import { storyPassGate } from "#stories/write/simulate";
import { ownershipDrops } from "#stories/write/validate/ownership";
import { NO_WAITING_PEOPLE } from "#stories/write/waitingPeople";

type SetStatusOp = Extract<StoryOp, { readonly kind: "SetStatus" }>;

interface StatusPlan {
  readonly index: number;
  readonly op: SetStatusOp;
}

export interface ApplyEvalPassOptions {
  readonly result: StoryWriterPassResult;
  readonly status: LongitudinalStatus;
  readonly revisionId: string;
}

const statusRow = (status: LongitudinalStatus): LockedStoryStatus => ({
  phase: status.phase,
  phaseSource: status.phaseSource,
  phaseChangedAt: DateTime.toDateUtc(status.phaseChangedAt),
  waitingOnMemberIds: status.waitingOnMemberIds,
  waitingOnPersonIds: [],
  waitingOnProbablePersonIds: [],
  waitingOnLabel: null,
  activityAt: DateTime.toDateUtc(status.phaseChangedAt),
  importedHistory: false,
});

const unchanged = (status: LongitudinalStatus) => ({ written: NOTHING_APPLIED, status });

const applyEvalGatePass = Effect.fn("evals.stories.longitudinal.applyGate")(function* ({
  result,
  status,
  revisionId,
}: ApplyEvalPassOptions) {
  const { ctx, outcome } = result;

  if (outcome._tag !== "Submitted") return unchanged(status);

  const origin: StoryWriteOrigin = {
    kind: "agent",
    writeId: storyWriteId(revisionId),
    passGate: storyPassGate(ctx.pass),
    revisionId,
    steerId: null,
    requestedByMemberId: null,
  };
  const ops = Array.map(outcome.ops, (op, index) => ({ index, op }));
  const owned = HashSet.fromIterable(Array.map(ownershipDrops(ctx, ops), ({ opIndex }) => opIndex));
  const [free, ownedOps] = Array.partition(ops, ({ index }) => HashSet.has(owned, index));
  const [unsupported, plans] = Array.partitionMap(
    Array.map(free, (at) => compileOp({ ctx, at, chart: Option.none() })),
    (compiled) => compiled,
  );

  const settled = yield* settlePlans({ plans, origin, storyId: ctx.storyId });

  const statusPlan = Array.findFirst(settled, ({ plan, status: planStatus }) =>
    plan.op.kind === "SetStatus" && planStatus === "applied"
      ? Option.some<StatusPlan>({ index: plan.index, op: plan.op })
      : Option.none(),
  );
  const decision = Option.map(statusPlan, (planned) => ({
    planned,
    decision: decideStatus({
      ctx,
      ...planned,
      row: statusRow(status),
      outside: NO_WAITING_PEOPLE,
    }),
  }));
  const held = Option.flatMap(decision, ({ planned, decision: decided }) =>
    StoryStatusDecision.$is("Hold")(decided) ? Option.some(planned) : Option.none(),
  );
  const next = Option.getOrElse(
    Option.flatMap(decision, ({ decision: decided }) =>
      StoryStatusDecision.$is("Apply")(decided)
        ? Option.some<LongitudinalStatus>({
            phase: decided.next.phase,
            phaseSource: decided.next.phaseSource,
            phaseChangedAt: DateTime.unsafeFromDate(decided.next.phaseChangedAt),
            waitingOnMemberIds: decided.next.waitingOnMemberIds,
          })
        : Option.none(),
    ),
    () => status,
  );
  const settledDrops = Array.getSomes(Array.map(settled, dropOf));
  const dropped: ReadonlyArray<StoryOpDropped> = [
    ...Array.map(ownedOps, ({ index, op }) => ({ index, op, reason: "owned" as const })),
    ...unsupported,
    ...settledDrops,
    ...Option.toArray(
      Option.map(held, ({ index, op }) => ({ index, op, reason: "phaseHeld" as const })),
    ),
  ];
  const droppedIndexes = HashSet.fromIterable(Array.map(dropped, ({ index }) => index));
  const applied = Array.filter(
    Array.map(settled, ({ plan, results }) => ({ index: plan.index, op: plan.op, results })),
    ({ index }) => !HashSet.has(droppedIndexes, index),
  );

  return {
    written: {
      revisionId: Option.some(revisionId),
      applied,
      dropped,
      conflicted:
        Array.some(settledDrops, (drop) => drop.reason === "conflict") ||
        Array.some(settled, ({ cleanupConflicted }) => cleanupConflicted),
      phaseMove: Option.liftPredicate(
        { from: status.phase, to: next.phase },
        ({ from, to }) => from !== to,
      ),
    } satisfies StoryPassApplied,
    status: next,
  };
});

export const applyEvalPass = Effect.fn("evals.stories.longitudinal.apply")(function* (
  options: ApplyEvalPassOptions,
) {
  const { result, status, revisionId } = options;

  if (result.ctx.pass._tag !== "Readers") return yield* applyEvalGatePass(options);

  const written = yield* applyByGate({
    result,
    apply: (gateResult, gate) =>
      Effect.map(
        applyEvalGatePass({ result: gateResult, status, revisionId: `${revisionId}:${gate}` }),
        (applied) => applied.written,
      ),
  });

  return { written, status };
});
