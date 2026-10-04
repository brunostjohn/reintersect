import type { SlackTeamInfo, SlackToken } from "@reintersect/effect/services";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Slack } from "@reintersect/effect/services";
import { Array, Effect, HashSet, Option, Order, pipe, String } from "effect";
import { importToken } from "#slackImport/runState";

const SHARED_TEAM_LOOKUP_CONCURRENCY = 4;

interface SharedTeamIdentity {
  readonly slackTeamId: string;
  readonly name: string | null;
  readonly iconUrl: string | null;
}

const unresolved = (slackTeamId: string): SharedTeamIdentity => ({
  slackTeamId,
  name: null,
  iconUrl: null,
});

const identityOf = (slackTeamId: string, team: SlackTeamInfo): SharedTeamIdentity =>
  team.id === slackTeamId
    ? {
        slackTeamId,
        name: Option.getOrNull(Option.liftPredicate(team.name.trim(), String.isNonEmpty)),
        iconUrl: Option.getOrNull(team.iconUrl),
      }
    : unresolved(slackTeamId);

interface LookUpSharedTeamsOptions {
  readonly token: SlackToken;
  readonly teamIds: ReadonlyArray<string>;
}

const lookUpSharedTeams = Effect.fn("slackImport.lookUpSharedTeams")(function* ({
  token,
  teamIds,
}: LookUpSharedTeamsOptions) {
  const slack = yield* Slack;

  return yield* Effect.forEach(
    teamIds,
    (slackTeamId) => {
      const skip = (cause: string) =>
        Effect.logWarning("A shared Slack workspace stays unnamed", { cause }).pipe(
          Effect.as(unresolved(slackTeamId)),
        );

      return slack.teamInfo(token, slackTeamId).pipe(
        Effect.map((team) => identityOf(slackTeamId, team)),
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

export const recordSharedTeams = Effect.fn("slackImport.recordSharedTeams")(function* ({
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

  const named = yield* db.slackImportSharedTeam.findMany({
    where: { importId, slackTeamId: { in: distinct }, name: { not: null } },
    select: { slackTeamId: true },
  });
  const namedIds = HashSet.fromIterable(Array.map(named, ({ slackTeamId }) => slackTeamId));
  const pending = Array.filter(distinct, (slackTeamId) => !HashSet.has(namedIds, slackTeamId));

  yield* Effect.annotateCurrentSpan({ "slack_import.shared_team_pending": pending.length });

  if (!Array.isNonEmptyReadonlyArray(pending)) return distinct.length;

  const unnamed = (cause: string) =>
    Effect.logWarning("Shared Slack workspaces stay unnamed", { importId, cause }).pipe(
      Effect.as(Array.map(pending, unresolved)),
    );
  const identities = yield* importToken(importId).pipe(
    Effect.flatMap((token) => lookUpSharedTeams({ token, teamIds: pending })),
    Effect.catchTags({
      SlackImportTokenMissingError: () => Effect.succeed(Array.map(pending, unresolved)),
      AgentEnvironmentDecryptionError: ({ _tag }) => unnamed(_tag),
      AgentEnvironmentAuthenticationError: ({ _tag }) => unnamed(_tag),
    }),
  );

  yield* db.$executeRaw(Prisma.sql`
    INSERT INTO "SlackImportSharedTeam" AS s ("importId", "slackTeamId", "name", "iconUrl", "createdAt")
    SELECT ${importId}::text, v.slack_team_id, v.name, v.icon_url, (now() AT TIME ZONE 'UTC')
    FROM unnest(
      ${Array.map(identities, ({ slackTeamId }) => slackTeamId)}::text[],
      ${Array.map(identities, ({ name }) => name)}::text[],
      ${Array.map(identities, ({ iconUrl }) => iconUrl)}::text[]
    ) AS v(slack_team_id, name, icon_url)
    ON CONFLICT ("importId", "slackTeamId") DO UPDATE SET
      "name" = COALESCE(EXCLUDED."name", s."name"),
      "iconUrl" = COALESCE(EXCLUDED."iconUrl", s."iconUrl")
  `);
  yield* Effect.annotateCurrentSpan({
    "slack_import.shared_team_named": Array.filter(identities, ({ name }) => name !== null).length,
  });

  return distinct.length;
});
