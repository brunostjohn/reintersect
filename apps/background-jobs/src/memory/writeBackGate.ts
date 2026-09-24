import type { ConnectorMemoryEvent } from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { connectorResourceProvider } from "#memory/connectorResources";

export interface WriteBackLinkedTeamIdsOptions {
  readonly event: ConnectorMemoryEvent;
  readonly organizationId: string;
}

export const writeBackLinkedTeamIds = Effect.fn("memory.writeBack.linkedTeamIds")(function* ({
  event,
  organizationId,
}: WriteBackLinkedTeamIdsOptions) {
  const db = yield* PrismaService;

  const externalId = Option.fromNullable(event.linear?.teamId ?? event.github?.repositoryId);

  if (Option.isNone(externalId)) return Array.empty<string>();

  const link = {
    organizationId,
    provider: connectorResourceProvider(event),
    externalId: externalId.value,
    commentBack: true,
  };
  const circleLinks = yield* db.workspaceIntegrationCircleLink.findMany({
    where: link,
    select: { teamId: true },
  });
  const workspaceLink = yield* db.workspaceIntegrationWorkspaceLink
    .findFirst({ where: link, select: { id: true } })
    .pipe(Effect.map(Option.fromNullable));
  const workspaceTeams = yield* Option.match(workspaceLink, {
    onNone: () => Effect.succeed(Array.empty<{ readonly id: string }>()),
    onSome: () =>
      db.team.findMany({
        where: { orgId: organizationId, visibility: "public" },
        select: { id: true },
      }),
  });

  return Array.dedupe([
    ...Array.map(circleLinks, ({ teamId }) => teamId),
    ...Array.map(workspaceTeams, ({ id }) => id),
  ]);
});
