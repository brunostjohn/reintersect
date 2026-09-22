import type { MemberAgentConversationCodingRepository } from "@reintersect/database";
import type { VercelSandboxInstance } from "@reintersect/effect/services";
import type { SandboxImageManifest } from "#services/codingSandboxImage";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { command } from "./codingWorkspaceCommands";
import { openedRepositories } from "./codingWorkspaceRepositoryResolution";
import { sandbox } from "./codingWorkspaceSandbox";

export interface PreviewTarget {
  readonly image: SandboxImageManifest;
  readonly sandboxId: string;
  readonly wrapper: VercelSandboxInstance;
  readonly session: { readonly id: string; readonly createdAt: Date };
  readonly repository: MemberAgentConversationCodingRepository | null;
  readonly attributedCommand: { readonly id: string } | null;
  readonly personalEnvironmentIncluded: boolean;
}

export const resolvePreviewTarget = Effect.fn("codingPreview.resolveTarget")(function* (
  commandId?: string,
) {
  const db = yield* PrismaService;

  const requested = commandId === undefined ? null : yield* command(commandId);
  const lease = yield* sandbox();
  const session = yield* lease.wrapper.runtimeSession;
  const attributedCommand =
    requested !== null && requested.vercelSessionId === session.id ? requested : null;
  const repository =
    attributedCommand === null
      ? yield* openedRepositories(lease.row.id).pipe(
          Effect.map((rows) => (rows.length === 1 ? rows[0] : null)),
        )
      : yield* Option.fromNullable(attributedCommand.repositoryId).pipe(
          Option.match({
            onNone: () => Effect.succeed(null),
            onSome: (id) =>
              db.memberAgentConversationCodingRepository.findUniqueOrThrow({ where: { id } }),
          }),
        );
  const personalEnvironmentIncluded =
    attributedCommand === null
      ? yield* db.memberAgentConversationCodingCommand
          .findFirst({
            where: {
              sandboxId: lease.row.id,
              state: { in: ["Queued", "Running"] },
              personalEnvironmentIncluded: true,
            },
            select: { id: true },
          })
          .pipe(Effect.map((personal) => personal !== null))
      : attributedCommand.personalEnvironmentIncluded;

  return {
    image: lease.image,
    sandboxId: lease.row.id,
    wrapper: lease.wrapper,
    session,
    repository,
    attributedCommand,
    personalEnvironmentIncluded,
  } satisfies PreviewTarget;
});
