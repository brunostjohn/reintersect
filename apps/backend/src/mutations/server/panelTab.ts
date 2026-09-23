import { BackgroundJobs } from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { panelTabClientMutators, RemovePanelTabArgsSchema } from "@reintersect/zero/mutations";
import { Effect, Option } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";

export const panelTabServerMutators = {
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
