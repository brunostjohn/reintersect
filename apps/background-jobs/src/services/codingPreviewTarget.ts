import type { Schema } from "effect";
import type { StartPreviewParameters } from "#ai/tools/coding/previewSchemas";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { CodingActionableError } from "#ai/tools/coding/errors";
import { command } from "./codingWorkspaceCommands";
import { repository } from "./codingWorkspaceRepositories";
import { sandbox } from "./codingWorkspaceSandbox";

export const resolvePreviewTarget = Effect.fn("codingPreview.resolveTarget")(function* (
  options: Schema.Struct.Type<typeof StartPreviewParameters>,
) {
  const db = yield* PrismaService;

  const running = options.commandId === undefined ? null : yield* command(options.commandId);
  const lease = yield* sandbox();
  const selectedRepository =
    options.repositoryId !== undefined
      ? (yield* repository({ repositoryId: options.repositoryId })).repo
      : yield* Option.fromNullable(running?.repositoryId).pipe(
          Option.match({
            onNone: () => Effect.succeed(null),
            onSome: (id) =>
              db.memberAgentConversationCodingRepository.findUniqueOrThrow({ where: { id } }),
          }),
        );

  if (running !== null && running.repositoryId !== (selectedRepository?.id ?? null))
    return yield* new CodingActionableError({
      code: "PREVIEW_UNAVAILABLE",
      message: "The selected repository does not match the app command's repository.",
      suggestedRecovery: "Omit repositoryId to use the command's own repository association.",
    });

  return {
    sandboxId: lease.row.id,
    wrapper: lease.wrapper,
    repository: selectedRepository,
    running,
  };
});
