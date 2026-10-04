import type { ConnectorMemoryEvent, ConnectorProvider } from "@reintersect/effect/schema";
import type { ConnectorMemoryTarget } from "#memory/connectorSource";
import { MemoryRepositoryAccess } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import {
  GRANOLA_WORKSPACE_FOLDER_ID,
  integrationProviderOfTarget,
} from "@reintersect/effect/schema";
import { Array, Effect, HashSet, Match, Option } from "effect";
import { connectedCircleIds } from "#services/connectedCircles";

interface ConnectorMemoryTargets {
  readonly targets: Array.NonEmptyReadonlyArray<ConnectorMemoryTarget>;
  readonly workspaceLinked: boolean;
}

interface ConnectorLinks {
  readonly circles: ReadonlyArray<ConnectorMemoryTarget>;
  readonly workspaceLinked: boolean;
}

interface ConnectorLinksOptions {
  readonly circleExternalIds: ReadonlyArray<string>;
  readonly organizationId: string;
  readonly provider: ConnectorProvider;
  readonly workspaceExternalIds: ReadonlyArray<string>;
}

const connectorLinks = Effect.fn("memory.connectorTargets.links")(function* ({
  circleExternalIds,
  organizationId,
  provider,
  workspaceExternalIds,
}: ConnectorLinksOptions) {
  const db = yield* PrismaService;

  const where = { organizationId, provider: integrationProviderOfTarget(provider) };
  const circleLinks = yield* db.workspaceIntegrationCircleLink.findMany({
    where: { ...where, externalId: { in: [...circleExternalIds] }, team: { external: false } },
    select: { teamId: true, team: { select: { name: true } } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  const connected = yield* connectedCircleIds(Array.map(circleLinks, ({ teamId }) => teamId));
  const workspaceLink = yield* db.workspaceIntegrationWorkspaceLink
    .findFirst({
      where: { ...where, externalId: { in: [...workspaceExternalIds] } },
      select: { id: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  return {
    circles: Array.filterMap(circleLinks, (row) =>
      HashSet.has(connected, row.teamId)
        ? Option.none()
        : Option.some<ConnectorMemoryTarget>({
            kind: "circle",
            teamId: row.teamId,
            name: row.team.name,
          }),
    ),
    workspaceLinked: Option.isSome(workspaceLink),
  };
});

const linkedTargets = ({ circles, workspaceLinked }: ConnectorLinks) => {
  if (Array.isNonEmptyReadonlyArray(circles)) {
    return Option.some<ConnectorMemoryTargets>({ targets: circles, workspaceLinked });
  }

  if (workspaceLinked) {
    return Option.some<ConnectorMemoryTargets>({
      targets: [{ kind: "workspace" }],
      workspaceLinked,
    });
  }

  return Option.none<ConnectorMemoryTargets>();
};

interface ConnectorMemoryTargetsOptions {
  readonly event: ConnectorMemoryEvent;
  readonly organizationId: string;
}

const githubTargets = Effect.fn("memory.connectorTargets.github")(function* ({
  event,
  organizationId,
}: ConnectorMemoryTargetsOptions) {
  const repositoryAccess = yield* MemoryRepositoryAccess;

  const details = Option.fromNullable(event.github);

  if (Option.isNone(details)) return Option.none<ConnectorMemoryTargets>();

  const { repositoryFullName, repositoryId } = details.value;
  const { verified } = yield* repositoryAccess.accessibleRepositoryIds({
    orgId: organizationId,
    repositoryIds: [repositoryId],
  });

  if (!verified.has(repositoryId)) return Option.none<ConnectorMemoryTargets>();

  const links = yield* connectorLinks({
    circleExternalIds: [repositoryId],
    organizationId,
    provider: "github",
    workspaceExternalIds: [repositoryId],
  });

  return Option.some<ConnectorMemoryTargets>({
    targets: [{ kind: "repository", repositoryId, repositoryFullName }, ...links.circles],
    workspaceLinked: links.workspaceLinked,
  });
});

const granolaTargets = Effect.fn("memory.connectorTargets.granola")(function* ({
  event,
  organizationId,
}: ConnectorMemoryTargetsOptions) {
  const details = Option.fromNullable(event.granola);

  if (Option.isNone(details)) return Option.none<ConnectorMemoryTargets>();

  const { folderIds } = details.value;
  const links = yield* connectorLinks({
    circleExternalIds: folderIds,
    organizationId,
    provider: "granola",
    workspaceExternalIds: [...folderIds, GRANOLA_WORKSPACE_FOLDER_ID],
  });

  return linkedTargets(links);
});

const linearTargets = Effect.fn("memory.connectorTargets.linear")(function* ({
  event,
  organizationId,
}: ConnectorMemoryTargetsOptions) {
  const details = Option.fromNullable(event.linear);

  if (Option.isNone(details)) return Option.none<ConnectorMemoryTargets>();

  const { teamId } = details.value;
  const links = yield* connectorLinks({
    circleExternalIds: [teamId],
    organizationId,
    provider: "linear",
    workspaceExternalIds: [teamId],
  });

  return linkedTargets(links);
});

export const connectorMemoryTargets = ({ event, organizationId }: ConnectorMemoryTargetsOptions) =>
  Match.value(event.provider).pipe(
    Match.when("github", () => githubTargets({ event, organizationId })),
    Match.when("granola", () => granolaTargets({ event, organizationId })),
    Match.when("linear", () => linearTargets({ event, organizationId })),
    Match.exhaustive,
  );
