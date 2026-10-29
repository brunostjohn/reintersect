import type { SessionCtx } from "#helpers/types";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Array, Clock, Effect, Option, pipe, Struct } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { AlreadyExistsException, NotAllowedException } from "#effect/errors";
import { gateColumns, readableStoryRow } from "#helpers/index";
import { assertPassesGate, findLiveStory, unavailable } from "#mutations/stories/access";
import {
  StoryAskArgsSchema,
  StoryRetryRunArgsSchema,
  StoryRunIdArgsSchema,
  StorySteerArgsSchema,
} from "#mutations/stories/schemas";

const RETRYABLE_RUN_STATES = ["applied", "empty", "failed"] as const;

interface QueuedRunOptions {
  readonly ctx: SessionCtx;
  readonly storyId: string;
  readonly createdAt: number;
}

const queuedRun = ({ ctx, storyId, createdAt }: QueuedRunOptions) => ({
  storyId,
  memberId: ctx.memberId,
  state: "queued" as const,
  segmentBlockIds: [],
  writeIds: [],
  attempt: 1,
  createdAt,
  updatedAt: createdAt,
});

interface FindOwnRunOptions {
  readonly ctx: SessionCtx;
  readonly runId: string;
}

const findOwnRun = Effect.fn("stories.findOwnRun.client")(function* ({
  ctx,
  runId,
}: FindOwnRunOptions) {
  const tx = yield* TransactionService;

  return yield* tx
    .run(
      builder.storyAgentRun
        .where("id", "=", runId)
        .where("memberId", "=", ctx.memberId)
        .where(readableStoryRow(ctx))
        .one(),
    )
    .pipe(
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", unavailable("That run isn't available.")),
    );
});

export const storyRunClientMutators = {
  ask: defineEffectMutator(
    StoryAskArgsSchema,
    Effect.fn("stories.ask.client")(function* ({
      args: { runId, storyId, blockId, prompt, gate, createdAt },
      ctx,
    }) {
      const tx = yield* TransactionService;

      yield* findLiveStory({ ctx, storyId });
      yield* assertPassesGate({ ctx, gate });
      yield* tx.mutate.storyAgentRun.insert({
        ...queuedRun({ ctx, storyId, createdAt }),
        ...gateColumns(gate),
        id: runId,
        kind: "prompt",
        promptBlockId: blockId,
        instruction: prompt,
      });
    }),
  ),
  steer: defineEffectMutator(
    StorySteerArgsSchema,
    Effect.fn("stories.steer.client")(function* ({
      args: { runId, storyId, anchor, instruction, gate, createdAt },
      ctx,
    }) {
      const tx = yield* TransactionService;

      yield* findLiveStory({ ctx, storyId });
      yield* assertPassesGate({ ctx, gate });
      yield* tx.mutate.storyAgentRun.insert({
        ...queuedRun({ ctx, storyId, createdAt }),
        ...gateColumns(gate),
        id: runId,
        kind: "steer",
        anchor,
        instruction,
      });
    }),
  ),
  undoRun: defineEffectMutator(
    StoryRunIdArgsSchema,
    Effect.fn("stories.undoRun.client")(function* ({ args: { runId }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const run = yield* findOwnRun({ ctx, runId });

      if (run.state !== "applied" || run.settledAt != null)
        return yield* new NotAllowedException({ message: "That run can't be undone now." });

      const changed = run.undoRequestedAt == null;

      yield* tx.mutate.storyAgentRun
        .update({ id: runId, undoRequestedAt: now, updatedAt: now })
        .pipe(Effect.when(() => changed));

      return { changed };
    }),
  ),
  retryRun: defineEffectMutator(
    StoryRetryRunArgsSchema,
    Effect.fn("stories.retryRun.client")(function* ({ args: { runId, newRunId }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const run = yield* findOwnRun({ ctx, runId });

      yield* findLiveStory({ ctx, storyId: run.storyId });

      if (!pipe(RETRYABLE_RUN_STATES, Array.contains(run.state)) || run.settledAt != null)
        return yield* new NotAllowedException({ message: "That run can't be tried again now." });

      const retry = yield* tx.run(builder.storyAgentRun.where("retryOfRunId", "=", runId).one());

      if (retry !== undefined)
        return yield* new AlreadyExistsException({
          message: "That run was already tried again.",
          entityName: "storyAgentRun",
        });

      yield* tx.mutate.storyAgentRun.insert({
        ...queuedRun({ ctx, storyId: run.storyId, createdAt: now }),
        ...Struct.pick(
          run,
          "kind",
          "promptBlockId",
          "anchor",
          "instruction",
          "gateKind",
          "gateKey",
          "gateTeamId",
          "gateAgentConversationId",
          "gatePairAId",
          "gatePairBId",
          "gateMemberId",
        ),
        id: newRunId,
        retryOfRunId: runId,
        attempt: run.attempt + 1,
      });
    }),
  ),
  settleRun: defineEffectMutator(
    StoryRunIdArgsSchema,
    Effect.fn("stories.settleRun.client")(function* ({ args: { runId }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const run = yield* findOwnRun({ ctx, runId });
      const changed = run.settledAt == null;

      yield* tx.mutate.storyAgentRun
        .update({ id: runId, settledAt: now, updatedAt: now })
        .pipe(Effect.when(() => changed));

      return { changed };
    }),
  ),
};
