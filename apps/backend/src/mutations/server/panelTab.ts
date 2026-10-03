import { BackgroundJobs } from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import {
  type CodingCommandTarget,
  type CodingPreviewTarget,
  readableCodingCommandById,
  readableCodingPreviewById,
  readableConversationTaskById,
  type WithMemberId,
} from "@reintersect/zero/helpers";
import {
  AddPanelTabArgsSchema,
  NavigatePanelTabArgsSchema,
  panelTabClientMutators,
  RemovePanelTabArgsSchema,
} from "@reintersect/zero/mutations";
import { Effect, Match, Option } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";

const requireReadableCommand = Effect.fn("panelTab.requireReadableCommand")(function* (
  ctx: WithMemberId,
  target: CodingCommandTarget,
) {
  const tx = yield* TransactionService;

  const command = yield* tx
    .run(readableCodingCommandById(ctx, target)(builder.memberAgentConversationCodingCommand).one())
    .pipe(Effect.map(Option.fromNullable));

  yield* Effect.fail(
    new NotAllowedException({ message: "That command isn't available in this conversation." }),
  ).pipe(Effect.when(() => Option.isNone(command)));
});

interface SubagentTarget {
  readonly conversationId: string;
  readonly taskId: string;
}

const requireReadableSubagent = Effect.fn("panelTab.requireReadableSubagent")(function* (
  ctx: WithMemberId,
  { conversationId, taskId }: SubagentTarget,
) {
  const tx = yield* TransactionService;

  const task = yield* tx
    .run(
      readableConversationTaskById(ctx, { conversationId, taskId, kind: "Subagent" })(
        builder.memberAgentConversationTask,
      ).one(),
    )
    .pipe(Effect.map(Option.fromNullable));

  yield* Effect.fail(
    new NotAllowedException({ message: "That subagent isn't available in this conversation." }),
  ).pipe(Effect.when(() => Option.isNone(task)));
});

const requireReadablePreview = Effect.fn("panelTab.requireReadablePreview")(function* (
  ctx: WithMemberId,
  target: CodingPreviewTarget,
) {
  const tx = yield* TransactionService;

  const preview = yield* tx
    .run(readableCodingPreviewById(ctx, target)(builder.memberAgentConversationCodingPreview).one())
    .pipe(Effect.map(Option.fromNullable));

  yield* Effect.fail(
    new NotAllowedException({ message: "That preview isn't available in this conversation." }),
  ).pipe(Effect.when(() => Option.isNone(preview)));
});

export const panelTabServerMutators = {
  add: defineServerEffectMutator(
    AddPanelTabArgsSchema,
    Effect.fn("panelTab.add.server")(function* ({ args, ctx }) {
      yield* Match.value(args).pipe(
        Match.when({ kind: "commandTerminal" }, ({ conversationId, targetId }) =>
          requireReadableCommand(ctx, { conversationId, commandId: targetId }),
        ),
        Match.when({ kind: "subagent" }, ({ conversationId, targetId }) =>
          requireReadableSubagent(ctx, { conversationId, taskId: targetId }),
        ),
        Match.when({ kind: "browser", targetId: Match.string }, ({ conversationId, targetId }) =>
          requireReadablePreview(ctx, { conversationId, previewId: targetId }),
        ),
        Match.orElse(() => Effect.void),
      );

      yield* panelTabClientMutators.add.effect({ args, ctx });
    }),
  ),

  navigate: defineServerEffectMutator(
    NavigatePanelTabArgsSchema,
    Effect.fn("panelTab.navigate.server")(function* ({ args: { id, targetId, ...restArgs }, ctx }) {
      const tx = yield* TransactionService;

      const tab = yield* tx
        .run(
          builder.memberAgentConversationPanelTab
            .where("id", "=", id)
            .where("memberId", "=", ctx.memberId)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      yield* Effect.transposeMapOption(tab, ({ conversationId }) =>
        requireReadablePreview(ctx, { conversationId, previewId: targetId }),
      );

      yield* panelTabClientMutators.navigate.effect({ args: { id, targetId, ...restArgs }, ctx });
    }),
  ),

  remove: defineServerEffectMutator(
    RemovePanelTabArgsSchema,
    Effect.fn("panelTab.remove.server")(function* ({ args: { id }, ctx }) {
      const tx = yield* TransactionService;
      const schedule = yield* BackgroundJobs;

      const tab = yield* tx
        .run(
          builder.memberAgentConversationPanelTab
            .where("id", "=", id)
            .where("memberId", "=", ctx.memberId)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      yield* panelTabClientMutators.remove.effect({ args: { id }, ctx });

      yield* Effect.transposeMapOption(tab, ({ conversationId, kind }) =>
        Effect.gen(function* () {
          const sandbox = yield* tx.run(
            builder.memberAgentConversationCodingSandbox
              .where("conversationId", "=", conversationId)
              .one(),
          );

          yield* schedule("kill-coding-terminal-session", {
            payload: { conversationId, tabId: id },
            idempotencyKey: `kill-terminal-${id}`,
          }).pipe(
            defer,
            Effect.when(() => kind === "terminal" && sandbox?.state === "Running"),
          );
        }),
      );
    }),
  ),
};
