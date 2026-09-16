import type { Schema } from "effect";
import type { StartPreviewParameters } from "#ai/tools/coding/previewSchemas";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { command } from "./codingWorkspaceCommands";
import { openedRepositories } from "./codingWorkspaceRepositoryResolution";
import { sandbox } from "./codingWorkspaceSandbox";

export const resolvePreviewTarget = Effect.fn("codingPreview.resolveTarget")(function* (
  options: Schema.Struct.Type<typeof StartPreviewParameters>,
) {
  const db = yield* PrismaService;

  const running = options.commandId === undefined ? null : yield* command(options.commandId);
  const lease = yield* sandbox();
  const selectedRepository =
    running === null
      ? yield* openedRepositories(lease.row.id).pipe(
          Effect.map((rows) => (rows.length === 1 ? rows[0] : null)),
        )
      : yield* Option.fromNullable(running.repositoryId).pipe(
          Option.match({
            onNone: () => Effect.succeed(null),
            onSome: (id) =>
              db.memberAgentConversationCodingRepository.findUniqueOrThrow({ where: { id } }),
          }),
        );

  return {
    sandboxId: lease.row.id,
    wrapper: lease.wrapper,
    repository: selectedRepository,
    running,
  };
});
