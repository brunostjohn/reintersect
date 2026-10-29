import type { StoryWriteOrigin } from "@reintersect/story-doc";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type {
  ApplyWriterPassOptions,
  StoryOpDropped,
  StoryOpPlan,
  StoryOpWritten,
  StoryPassApplied,
  StoryPhaseMove,
} from "#stories/write/applyTypes";
import type { StoryPassContext } from "#stories/write/types";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { StoryAudience, storyAudienceKind } from "@reintersect/effect/schema";
import { Array, Effect, HashSet, Option } from "effect";
import { notifyOverriddenEditors } from "#stories/edits/override";
import { requestStorySearchSyncQuietly } from "#stories/searchSync";
import { regateOnDrift } from "#stories/write/applyDrift";
import { preWriteDrops, recheckEvidence, STORY_RECHECKED_SUMMARY } from "#stories/write/applyGates";
import { settleInStages, settlePlanBudgets } from "#stories/write/applySettle";
import { storyChartNode } from "#stories/write/charts";
import { compileOp } from "#stories/write/compile";
import { passCursorAt } from "#stories/write/cursor";
import { loadInlineLinks } from "#stories/write/inlineLinks";
import {
  decideStatus,
  lockStoryStatus,
  StoryStatusDecision,
  writeStatus,
} from "#stories/write/phase";
import { revisionOpRows, writeRevision } from "#stories/write/revision";
import { dropOf } from "#stories/write/settle";
import { storyPassGate } from "#stories/write/simulate";
import { loadWaitingPeople } from "#stories/write/waitingPeople";

export const NOTHING_APPLIED: StoryPassApplied = {
  revisionId: Option.none(),
  applied: [],
  dropped: [],
  conflicted: false,
  phaseMove: Option.none(),
};

export const storyWriteId = (revisionId: string) => `write:${revisionId}`;

type SetStatusOp = Extract<StoryOpPlan["op"], { readonly kind: "SetStatus" }>;

interface StatusPlan {
  readonly index: number;
  readonly op: SetStatusOp;
}

interface CommitPassOptions {
  readonly revisionId: string;
  readonly reason: ApplyWriterPassOptions["reason"];
  readonly result: ApplyWriterPassOptions["result"];
  readonly summary: string;
  readonly written: ReadonlyArray<StoryOpWritten>;
  readonly statusPlan: Option.Option<StatusPlan>;
  readonly conflicted: boolean;
}

const NOT_COMMITTED = {
  held: Option.none<StatusPlan>(),
  revised: false,
  move: Option.none<StoryPhaseMove>(),
};

interface SettleStatusOptions {
  readonly ctx: StoryPassContext;
  readonly plan: StatusPlan;
}

const settleStatus = Effect.fn("stories.write.settleStatus")(function* ({
  ctx,
  plan,
}: SettleStatusOptions) {
  const db = yield* PrismaService;

  const outside = yield* loadWaitingPeople(ctx);

  return yield* db.$transaction(
    Effect.gen(function* () {
      const locked = yield* lockStoryStatus(ctx.storyId);
      const decision = Option.map(locked, (row) => decideStatus({ ctx, ...plan, row, outside }));
      const move = yield* Effect.transposeMapOption(
        Option.filter(decision, StoryStatusDecision.$is("Apply")),
        (apply) => writeStatus({ ctx, op: plan.op, decision: apply }),
      ).pipe(Effect.map(Option.flatten));

      return { plan, decision, move };
    }),
  );
});

const commitPass = Effect.fn("stories.write.commit")(function* ({
  revisionId,
  reason,
  result,
  summary,
  written,
  statusPlan,
  conflicted,
}: CommitPassOptions) {
  const db = yield* PrismaService;

  const { ctx } = result;
  const settled = yield* Effect.transposeMapOption(statusPlan, (plan) =>
    settleStatus({ ctx, plan }),
  );
  const status = Option.flatMap(settled, ({ plan, decision }) =>
    Option.map(Option.filter(decision, StoryStatusDecision.$is("Apply")), (apply) => ({
      op: plan.op,
      decision: apply,
    })),
  );
  const held = Option.flatMap(settled, ({ plan, decision }) =>
    Option.as(Option.filter(decision, StoryStatusDecision.$is("Hold")), plan),
  );

  yield* requestStorySearchSyncQuietly([ctx.storyId]).pipe(
    Effect.when(() => Option.isSome(status)),
  );

  const rows = revisionOpRows({ revisionId, result, written, status });

  if (!Array.isNonEmptyReadonlyArray(rows)) return { ...NOT_COMMITTED, held };

  yield* db.$transaction(
    writeRevision({
      revisionId,
      reason,
      summary,
      result,
      rows,
      throughAt: Option.liftPredicate(passCursorAt(ctx), () => !conflicted && reason !== "distill"),
    }),
  );

  return { held, revised: true, move: Option.flatMap(settled, ({ move }) => move) };
});

export const applyWriterPass = Effect.fn("stories.write.apply")(function* ({
  reason,
  result,
}: ApplyWriterPassOptions) {
  const { ctx, outcome } = result;

  if (ctx.pass._tag === "Readers") {
    return yield* Effect.dieMessage("A reader-set pass applies one gate at a time");
  }
  if (outcome._tag !== "Submitted") return NOTHING_APPLIED;

  const recheck = yield* recheckEvidence(ctx);

  const revisionId = createId();
  const origin: StoryWriteOrigin = {
    kind: "agent",
    writeId: storyWriteId(revisionId),
    passGate: storyPassGate(ctx.pass),
    revisionId,
    steerId: null,
    requestedByMemberId: null,
  };
  const ops = Array.map(outcome.ops, (op, index) => ({ index, op }));
  const early = preWriteDrops({ ctx, ops, recheck });

  yield* Effect.transposeMapOption(
    Option.filter(Option.fromNullable(storyPassGate(ctx.pass)), () =>
      Array.some(early, (drop) => drop.reason === "retold"),
    ),
    (gate) =>
      Effect.logInfo("Dropped a gate pass insert that retells another part of the story", {
        storyId: ctx.storyId,
        gateKind: storyAudienceKind(StoryAudience.Gated({ gate })),
      }),
  );

  const earlyIndexes = HashSet.fromIterable(Array.map(early, ({ index }) => index));
  const free = Array.filter(ops, ({ index }) => !HashSet.has(earlyIndexes, index));
  const charts = yield* Effect.forEach(free, (at) =>
    at.op.kind === "InsertChart"
      ? storyChartNode({ ctx, op: at.op })
      : Effect.succeed(Option.none<StoryNodeJson>()),
  );
  const inlineLinks = yield* loadInlineLinks({
    organizationId: recheck.organizationId,
    ctx,
    ops: Array.map(free, ({ op }) => op),
  });
  const linked = { ...ctx, inlineLinks };
  const [unsupported, compiled] = Array.partitionMap(
    Array.zipWith(free, charts, (at, chart) => compileOp({ ctx: linked, at, chart })),
    (plan) => plan,
  );
  const budgeted = settlePlanBudgets({ ctx, plans: compiled });
  const staged = yield* settleInStages({ ctx, plans: budgeted.plans, origin });
  const { settled } = staged;
  const statusPlan = Array.findFirst(settled, ({ plan, status }) =>
    plan.op.kind === "SetStatus" && status === "applied"
      ? Option.some<StatusPlan>({ index: plan.index, op: plan.op })
      : Option.none(),
  );
  const written = Array.filter(
    Array.map(settled, ({ plan, results }) => ({ index: plan.index, op: plan.op, results })),
    ({ results }) => Array.isNonEmptyReadonlyArray(results),
  );
  const settledDrops = Array.getSomes(Array.map(settled, dropOf));
  const conflicted =
    Array.some(settledDrops, (drop) => drop.reason === "conflict") ||
    Array.some(settled, ({ cleanupConflicted }) => cleanupConflicted);

  yield* regateOnDrift({
    ctx,
    recheck,
    ops: [
      ...Array.map(written, ({ op }) => op),
      ...Option.toArray(Option.map(statusPlan, ({ op }) => op)),
    ],
  });

  const committed = yield* Effect.if(
    Array.isNonEmptyReadonlyArray(written) || Option.isSome(statusPlan),
    {
      onTrue: () =>
        commitPass({
          revisionId,
          reason,
          result,
          summary: recheck.narrowed ? STORY_RECHECKED_SUMMARY : outcome.summary,
          written,
          statusPlan,
          conflicted,
        }),
      onFalse: () => Effect.succeed(NOT_COMMITTED),
    },
  );

  yield* Effect.when(
    notifyOverriddenEditors({ ctx, revisionId, written }),
    () => committed.revised,
  );

  const dropped: ReadonlyArray<StoryOpDropped> = [
    ...early,
    ...unsupported,
    ...budgeted.dropped,
    ...staged.dropped,
    ...settledDrops,
    ...Option.toArray(
      Option.map(committed.held, ({ index, op }) => ({ index, op, reason: "phaseHeld" as const })),
    ),
  ];
  const droppedIndexes = HashSet.fromIterable(Array.map(dropped, ({ index }) => index));

  return {
    revisionId: Option.liftPredicate(revisionId, () => committed.revised),
    applied: Array.filter(
      Array.map(settled, ({ plan, results }) => ({ index: plan.index, op: plan.op, results })),
      ({ index }) => !HashSet.has(droppedIndexes, index),
    ),
    dropped,
    conflicted,
    phaseMove: committed.move,
  } satisfies StoryPassApplied;
});
