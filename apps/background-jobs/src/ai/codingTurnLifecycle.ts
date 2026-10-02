import type { CodingConversationContextValue } from "#ai/tools/coding/context";
import type { TurnUser } from "./agentTurnContext";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Cause, Effect, Exit } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import {
  parkAgentTaskContinuations,
  promoteForegroundCommandTasks,
} from "#exports/services/agentTaskContinuations";
import { CodingWorkspace } from "#services/codingWorkspace";

export interface StartCodingTurnOptions {
  readonly conversationId: string;
  readonly repositoryIds: ReadonlyArray<string>;
  readonly user: TurnUser;
  readonly codingContext: CodingConversationContextValue;
}

export const startCodingTurn = Effect.fnUntraced(function* ({
  conversationId,
  repositoryIds,
  user,
  codingContext,
}: StartCodingTurnOptions) {
  const codingWorkspace = yield* CodingWorkspace;
  const db = yield* PrismaService;

  yield* codingWorkspace.resetTouchedRepositories(conversationId);
  yield* Effect.forEach(
    repositoryIds,
    (repositoryId) => codingWorkspace.seedTouchedRepository(conversationId, repositoryId),
    { discard: true },
  );
  yield* Effect.addFinalizer(() => codingWorkspace.clearTouchedRepositories(conversationId));

  yield* Effect.addFinalizer((exit) =>
    Effect.gen(function* () {
      if (Exit.isFailure(exit) && Cause.isInterruptedOnly(exit.cause)) {
        yield* parkAgentTaskContinuations(conversationId);

        return;
      }

      const promotedForegroundCommands = yield* promoteForegroundCommandTasks(conversationId);
      if (Exit.isSuccess(exit) || promotedForegroundCommands > 0) return;

      const activeForegroundCommands = yield* db.memberAgentConversationCodingCommand.count({
        where: {
          sandbox: { conversationId },
          mode: "Foreground",
          state: { in: ["Queued", "Running"] },
        },
      });
      if (activeForegroundCommands > 0) return;

      yield* Effect.scoped(
        codingWorkspace
          .salvage()
          .pipe(
            Effect.provideService(CurrentUser, user),
            Effect.provideService(CodingConversationContext, codingContext),
          ),
      );
    }).pipe(
      Effect.timeout("45 seconds"),
      Effect.catchAllCause(() =>
        Effect.logWarning("Failed to preserve unfinished coding work at turn end"),
      ),
    ),
  );
});
