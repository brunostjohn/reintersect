import type { IntegrationProviderValue } from "@reintersect/effect/schema";
import type { MemoryConversationOwner } from "#memory/types";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";

interface InstallingOwnerOptions {
  readonly organizationId: string;
  readonly provider: IntegrationProviderValue;
}

export const installingOwner = Effect.fn("memory.extractConnectorMemories.installingOwner")(
  function* ({ organizationId, provider }: InstallingOwnerOptions) {
    const db = yield* PrismaService;

    const integration = yield* db.workspaceIntegration
      .findUnique({
        where: { organizationId_provider: { organizationId, provider } },
        select: { status: true, installedByMember: { select: { id: true, userId: true } } },
      })
      .pipe(Effect.map(Option.fromNullable));
    const installer = Option.flatMap(integration, ({ installedByMember }) =>
      Option.fromNullable(installedByMember),
    );

    return {
      active: Option.exists(integration, ({ status }) => status === "Active"),
      subject: Option.map(
        installer,
        (member): MemoryConversationOwner => ({
          memberId: member.id,
          orgId: organizationId,
          userId: member.userId,
        }),
      ),
    };
  },
);
