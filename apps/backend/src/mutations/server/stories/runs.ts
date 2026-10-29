import type { StoryAgentRunKind, StoryGate } from "@reintersect/effect/schema";
import type { SessionCtx } from "@reintersect/zero/helpers";
import type { StorySteerLabel } from "#mutations/server/stories/types";
import { TransactionService } from "@reintersect/effect/clientServices";
import { StoryGateSchema } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { StoryPassageAnchorSchema } from "@reintersect/tiptap/isomorphic/story/attrs";
import { builder } from "@reintersect/zero";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import { gateColumns } from "@reintersect/zero/helpers";
import {
  STORY_GATE_REFUSED_MESSAGE,
  STORY_UNAVAILABLE_MESSAGE,
  StoryAskArgsSchema,
  StoryRetryRunArgsSchema,
  StoryRunIdArgsSchema,
  StorySteerArgsSchema,
  storyClientMutators,
} from "@reintersect/zero/mutations";
import { Array, Clock, Duration, Effect, Match, Option, Schema } from "effect";
import { clampCreatedAt } from "#mutations/server/createdAt";
import { recordStoryLabels } from "#mutations/server/stories/labels";
import {
  requireBlockGate,
  requirePassage,
  StoryPassages,
} from "#mutations/server/stories/passages";
import { StoryScheduler } from "#mutations/server/stories/scheduler";
import { defineServerEffectMutator } from "#zero/effect/server";

const STORY_RUN_UNDO_WINDOW = Duration.minutes(15);

const STORY_RUN_UNDO_CLOSED_MESSAGE = "That run can't be undone now.";

const refuseRetry = () =>
  Effect.fail(new NotAllowedException({ message: STORY_GATE_REFUSED_MESSAGE }));

interface RecheckRetryOptions {
  readonly ctx: SessionCtx;
  readonly storyId: string;
  readonly kind: StoryAgentRunKind;
  readonly promptBlockId: string | null;
  readonly anchor: unknown;
  readonly gateKey: string;
  readonly instruction: string;
  readonly appliedSegment: Option.Option<ReadonlyArray<string>>;
}

type RecheckAppliedOptions = Omit<RecheckRetryOptions, "ctx" | "appliedSegment"> & {
  readonly gate: StoryGate | null;
  readonly segmentBlockIds: ReadonlyArray<string>;
};

const appliedLabel = ({
  kind,
  promptBlockId,
  anchor,
  gateKey,
  instruction,
}: RecheckAppliedOptions) =>
  Match.value(kind).pipe(
    Match.when("prompt", () =>
      Option.map(
        Option.fromNullable(promptBlockId),
        (blockId): StorySteerLabel => ({ kind: "prompt", gateKey, blockId, instruction }),
      ),
    ),
    Match.when("steer", () =>
      Option.map(
        Schema.decodeUnknownOption(StoryPassageAnchorSchema)(anchor),
        (claimed): StorySteerLabel => ({
          kind: "highlight",
          gateKey,
          blockId: claimed.blockId,
          anchor: claimed,
          instruction,
        }),
      ),
    ),
    Match.exhaustive,
  );

const recheckApplied = Effect.fn("stories.retryRun.recheckApplied")(function* (
  options: RecheckAppliedOptions,
) {
  const passages = yield* StoryPassages;

  const { storyId, kind, gate, segmentBlockIds } = options;
  const blockGates = yield* Effect.forEach(segmentBlockIds, (blockId) =>
    passages.blockGate({ storyId, blockId }),
  ).pipe(
    Effect.catchTag("StoryPassagesUnavailableError", () =>
      Effect.fail(new NotAllowedException({ message: STORY_UNAVAILABLE_MESSAGE })),
    ),
  );
  const keepsRunGate = (blockGate: StoryGate | null) =>
    blockGate === gate || (kind === "steer" && blockGate === null);
  const unchanged =
    Array.isNonEmptyReadonlyArray(blockGates) &&
    Array.every(blockGates, (found) => Option.exists(found, keepsRunGate));

  if (!unchanged) return yield* refuseRetry();

  return yield* Option.match(appliedLabel(options), {
    onNone: refuseRetry,
    onSome: Effect.succeed,
  });
});

const recheckRetry = Effect.fn("stories.retryRun.recheck")(function* ({
  ctx,
  storyId,
  kind,
  promptBlockId,
  anchor,
  gateKey,
  instruction,
  appliedSegment,
}: RecheckRetryOptions) {
  const gate = Option.getOrNull(Schema.decodeOption(StoryGateSchema)(gateKey));

  if (Option.isSome(appliedSegment)) {
    return yield* recheckApplied({
      storyId,
      kind,
      promptBlockId,
      anchor,
      gateKey,
      gate,
      instruction,
      segmentBlockIds: appliedSegment.value,
    });
  }

  return yield* Match.value(kind).pipe(
    Match.when("prompt", () =>
      Option.match(Option.fromNullable(promptBlockId), {
        onNone: refuseRetry,
        onSome: (blockId) =>
          requireBlockGate({ ctx, storyId, blockId, gate }).pipe(
            Effect.map((): StorySteerLabel => ({ kind: "prompt", gateKey, blockId, instruction })),
          ),
      }),
    ),
    Match.when("steer", () =>
      Option.match(Schema.decodeUnknownOption(StoryPassageAnchorSchema)(anchor), {
        onNone: refuseRetry,
        onSome: (claimed) =>
          requirePassage({ ctx, storyId, anchor: claimed, gate }).pipe(
            Effect.map(
              (canonical): StorySteerLabel => ({
                kind: "highlight",
                gateKey,
                blockId: canonical.blockId,
                anchor: canonical,
                instruction,
              }),
            ),
          ),
      }),
    ),
    Match.exhaustive,
  );
});

export const storyRunServerMutators = {
  ask: defineServerEffectMutator(
    StoryAskArgsSchema,
    Effect.fn("stories.ask.server")(function* ({
      args: { runId, storyId, blockId, prompt, gate, createdAt },
      ctx,
    }) {
      const analytics = yield* AnalyticsService;
      const scheduler = yield* StoryScheduler;

      yield* requireBlockGate({ ctx, storyId, blockId, gate });
      yield* storyClientMutators.ask.effect({
        args: {
          runId,
          storyId,
          blockId,
          prompt,
          gate,
          createdAt: yield* clampCreatedAt(createdAt),
        },
        ctx,
      });
      yield* recordStoryLabels({
        ctx,
        storyId,
        steer: {
          kind: "prompt",
          gateKey: gateColumns(gate).gateKey,
          runId,
          blockId,
          instruction: prompt,
        },
      });
      yield* defer(
        scheduler.requestAgentRun({ runId, action: "run" }),
        analytics.sessionFromCtx(ctx).capture("story_agent_asked", {
          story_id: storyId,
          run_id: runId,
          gated: gate !== null,
        }),
      );
    }),
  ),
  steer: defineServerEffectMutator(
    StorySteerArgsSchema,
    Effect.fn("stories.steer.server")(function* ({
      args: { runId, storyId, anchor, instruction, gate, createdAt },
      ctx,
    }) {
      const analytics = yield* AnalyticsService;
      const scheduler = yield* StoryScheduler;

      const canonicalAnchor = yield* requirePassage({ ctx, storyId, anchor, gate });

      yield* storyClientMutators.steer.effect({
        args: {
          runId,
          storyId,
          anchor: canonicalAnchor,
          instruction,
          gate,
          createdAt: yield* clampCreatedAt(createdAt),
        },
        ctx,
      });
      yield* recordStoryLabels({
        ctx,
        storyId,
        steer: {
          kind: "highlight",
          gateKey: gateColumns(gate).gateKey,
          runId,
          blockId: canonicalAnchor.blockId,
          anchor: canonicalAnchor,
          instruction,
        },
      });
      yield* defer(
        scheduler.requestAgentRun({ runId, action: "run" }),
        analytics.sessionFromCtx(ctx).capture("story_steered", {
          story_id: storyId,
          run_id: runId,
          gated: gate !== null,
        }),
      );
    }),
  ),
  undoRun: defineServerEffectMutator(
    StoryRunIdArgsSchema,
    Effect.fn("stories.undoRun.server")(function* ({ args: { runId }, ctx }) {
      const tx = yield* TransactionService;
      const scheduler = yield* StoryScheduler;

      const now = yield* Clock.currentTimeMillis;
      const run = yield* tx.run(
        builder.storyAgentRun.where("id", "=", runId).where("memberId", "=", ctx.memberId).one(),
      );
      const closed = Option.exists(
        Option.fromNullable(run),
        ({ state, finishedAt }) =>
          state === "superseded" ||
          Option.exists(
            Option.fromNullable(finishedAt),
            (at) => now - at > Duration.toMillis(STORY_RUN_UNDO_WINDOW),
          ),
      );

      if (closed) return yield* new NotAllowedException({ message: STORY_RUN_UNDO_CLOSED_MESSAGE });

      const { changed } = yield* storyClientMutators.undoRun.effect({ args: { runId }, ctx });

      yield* defer(scheduler.requestAgentRun({ runId, action: "undo" })).pipe(
        Effect.when(() => changed),
      );
    }),
  ),
  retryRun: defineServerEffectMutator(
    StoryRetryRunArgsSchema,
    Effect.fn("stories.retryRun.server")(function* ({ args: { runId, newRunId }, ctx }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;
      const scheduler = yield* StoryScheduler;

      yield* storyClientMutators.retryRun.effect({ args: { runId, newRunId }, ctx });

      const previous = yield* tx
        .run(builder.storyAgentRun.where("id", "=", runId).one())
        .pipe(Effect.andThen(Option.fromNullable));
      const retry = yield* tx
        .run(builder.storyAgentRun.where("id", "=", newRunId).one())
        .pipe(Effect.andThen(Option.fromNullable));
      const steer = yield* recheckRetry({
        ctx,
        storyId: retry.storyId,
        kind: retry.kind,
        promptBlockId: retry.promptBlockId,
        anchor: retry.anchor,
        gateKey: retry.gateKey,
        instruction: retry.instruction,
        appliedSegment: Option.liftPredicate(
          previous.segmentBlockIds,
          () => previous.state === "applied",
        ),
      });

      yield* recordStoryLabels({
        ctx,
        storyId: retry.storyId,
        steer: { ...steer, runId: newRunId, outcome: "retried" },
      });
      yield* defer(
        scheduler.requestAgentRun({ runId: newRunId, action: "run" }),
        analytics.sessionFromCtx(ctx).capture("story_run_retried", {
          story_id: retry.storyId,
          run_id: newRunId,
          attempt: retry.attempt,
        }),
      );
    }),
  ),
  settleRun: defineServerEffectMutator(
    StoryRunIdArgsSchema,
    Effect.fn("stories.settleRun.server")(function* ({ args, ctx }) {
      yield* storyClientMutators.settleRun.effect({ args, ctx });
    }),
  ),
};
