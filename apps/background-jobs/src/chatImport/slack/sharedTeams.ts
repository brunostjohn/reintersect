import type { SlackTeamInfo, SlackToken } from "@reintersect/effect/services";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Slack } from "@reintersect/effect/services";
import { Array, Effect, HashSet, Option, Order, pipe, String } from "effect";
import { importToken } from "#chatImport/runState";

const SHARED_TEAM_LOOKUP_CONCURRENCY = 4;

interface SharedTeamIdentity {
  readonly sourceWorkspaceId: string;
  readonly name: string | null;
  readonly iconUrl: string | null;
}

const unresolved = (sourceWorkspaceId: string): SharedTeamIdentity => ({
  sourceWorkspaceId,
  name: null,
  iconUrl: null,
});

const identityOf = (sourceWorkspaceId: string, team: SlackTeamInfo): SharedTeamIdentity =>
  team.id === sourceWorkspaceId
    ? {
        sourceWorkspaceId,
        name: Option.getOrNull(Option.liftPredicate(team.name.trim(), String.isNonEmpty)),
        iconUrl: Option.getOrNull(team.iconUrl),
      }
    : unresolved(sourceWorkspaceId);

interface LookUpSharedTeamsOptions {
  readonly token: SlackToken;
  readonly teamIds: ReadonlyArray<string>;
}

const lookUpSharedTeams = Effect.fn("chatImport.lookUpSharedTeams")(function* ({
  token,
  teamIds,
}: LookUpSharedTeamsOptions) {
  const slack = yield* Slack;

  return yield* Effect.forEach(
    teamIds,
    (sourceWorkspaceId) => {
      const skip = (cause: string) =>
        Effect.logWarning("A shared Slack workspace stays unnamed", { cause }).pipe(
          Effect.as(unresolved(sourceWorkspaceId)),
        );

      return slack.teamInfo(token, sourceWorkspaceId).pipe(
        Effect.map((team) => identityOf(sourceWorkspaceId, team)),
        Effect.catchTags({
          SlackApiError: ({ cause }) => skip(cause._tag),
          SlackRateLimitedError: ({ _tag }) => skip(_tag),
          SlackTokenInvalidError: ({ _tag }) => skip(_tag),
        }),
      );
    },
    { concurrency: SHARED_TEAM_LOOKUP_CONCURRENCY },
  );
});

interface RecordSharedTeamsOptions {
  readonly importId: string;
  readonly teamIds: ReadonlyArray<string>;
}

export const recordSharedTeams = Effect.fn("chatImport.recordSharedTeams")(function* ({
  importId,
  teamIds,
}: RecordSharedTeamsOptions) {
  const db = yield* PrismaService;

  const distinct = pipe(teamIds, Array.dedupe, Array.sort(Order.string));

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.shared_team_count": distinct.length,
  });

  if (!Array.isNonEmptyReadonlyArray(distinct)) return 0;

  const named = yield* db.chatImportSharedTeam.findMany({
    where: { importId, sourceWorkspaceId: { in: distinct }, name: { not: null } },
    select: { sourceWorkspaceId: true },
  });
  const namedIds = HashSet.fromIterable(
    Array.map(named, ({ sourceWorkspaceId }) => sourceWorkspaceId),
  );
  const pending = Array.filter(
    distinct,
    (sourceWorkspaceId) => !HashSet.has(namedIds, sourceWorkspaceId),
  );

  yield* Effect.annotateCurrentSpan({ "slack_import.shared_team_pending": pending.length });

  if (!Array.isNonEmptyReadonlyArray(pending)) return distinct.length;

  const unnamed = (cause: string) =>
    Effect.logWarning("Shared Slack workspaces stay unnamed", { importId, cause }).pipe(
      Effect.as(Array.map(pending, unresolved)),
    );
  const identities = yield* importToken(importId).pipe(
    Effect.flatMap((token) => lookUpSharedTeams({ token, teamIds: pending })),
    Effect.catchTags({
      ChatImportTokenMissingError: () => Effect.succeed(Array.map(pending, unresolved)),
      AgentEnvironmentDecryptionError: ({ _tag }) => unnamed(_tag),
      AgentEnvironmentAuthenticationError: ({ _tag }) => unnamed(_tag),
    }),
  );

  yield* db.$executeRaw(Prisma.sql`
    INSERT INTO "ChatImportSharedTeam" AS s ("importId", "sourceWorkspaceId", "name", "iconUrl", "createdAt")
    SELECT ${importId}::text, v.source_workspace_id, v.name, v.icon_url, (now() AT TIME ZONE 'UTC')
    FROM unnest(
      ${Array.map(identities, ({ sourceWorkspaceId }) => sourceWorkspaceId)}::text[],
      ${Array.map(identities, ({ name }) => name)}::text[],
      ${Array.map(identities, ({ iconUrl }) => iconUrl)}::text[]
    ) AS v(source_workspace_id, name, icon_url)
    ON CONFLICT ("importId", "sourceWorkspaceId") DO UPDATE SET
      "name" = COALESCE(EXCLUDED."name", s."name"),
      "iconUrl" = COALESCE(EXCLUDED."iconUrl", s."iconUrl")
  `);
  yield* Effect.annotateCurrentSpan({
    "slack_import.shared_team_named": Array.filter(identities, ({ name }) => name !== null).length,
  });

  return distinct.length;
});
