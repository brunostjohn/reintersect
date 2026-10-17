import type { PlannedCircle } from "#chatImport/createCirclesSlugs";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Duration, Effect, pipe, Schema } from "effect";

export const CREATE_CIRCLES_TRANSACTION_TIMEOUT = Duration.seconds(30);

export class SlackCircleChunkConflict extends Schema.TaggedError<SlackCircleChunkConflict>()(
  "SlackCircleChunkConflict",
  { importId: Schema.String, reason: Schema.Literal("slugTaken", "groupLinked") },
) {}

interface WriteCircleChunkOptions {
  readonly importId: string;
  readonly orgId: string;
  readonly ownerMemberId: string;
  readonly createdAt: Date;
  readonly circles: ReadonlyArray<PlannedCircle>;
}

export const writeCircleChunk = Effect.fn("chatImport.writeCircleChunk")(function* ({
  importId,
  orgId,
  ownerMemberId,
  createdAt,
  circles,
}: WriteCircleChunkOptions) {
  const db = yield* PrismaService;

  const groupIds = Array.map(circles, ({ groupId }) => groupId);
  const teamIds = Array.map(circles, ({ teamId }) => teamId);
  const publicTeamIds = pipe(
    circles,
    Array.filter(({ visibility }) => visibility === "public"),
    Array.map(({ teamId }) => teamId),
  );
  const sourceMembers = Array.flatMap(circles, ({ teamId, joinedSourceIds }) =>
    Array.map(joinedSourceIds, (sourceUserId) => ({ teamId, sourceUserId })),
  );

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.circles.chunk": circles.length,
    "slack_import.circles.public": publicTeamIds.length,
    "slack_import.circles.private_source_members": sourceMembers.length,
  });

  yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.$queryRaw(
        Prisma.sql`SELECT "id" FROM "organization" WHERE "id" = ${orgId} FOR NO KEY UPDATE`,
      );

      const slugTaken = yield* db.team.count({
        where: { orgId, slug: { in: Array.map(circles, ({ slug }) => slug) } },
      });

      if (slugTaken > 0) {
        return yield* new SlackCircleChunkConflict({ importId, reason: "slugTaken" });
      }

      const inserted = yield* db.team.createMany({
        data: Array.map(circles, ({ teamId, name, emoji, slug, visibility, kind }) => ({
          id: teamId,
          name,
          emoji,
          slug,
          visibility,
          orgId,
          createdAt,
          ...(kind === null ? {} : { kind }),
        })),
        skipDuplicates: true,
      });

      if (inserted.count !== circles.length) {
        return yield* new SlackCircleChunkConflict({ importId, reason: "slugTaken" });
      }

      yield* db.teamHead.createMany({ data: Array.map(teamIds, (id) => ({ id, createdAt })) });

      yield* db.teamMember.createMany({
        data: Array.map(circles, ({ teamId, ownerMembershipId }) => ({
          id: ownerMembershipId,
          teamId,
          memberId: ownerMemberId,
          role: "owner" as const,
          disabled: false,
          notificationMode: "all" as const,
          createdAt,
          updatedAt: createdAt,
        })),
      });
      yield* db
        .$executeRaw(
          Prisma.sql`
            INSERT INTO "TeamMember"
              ("id", "teamId", "memberId", "role", "disabled", "notificationMode", "joinedAt", "createdAt", "updatedAt")
            SELECT
              circle.team_id || '_' || m."id",
              circle.team_id,
              m."id",
              'member'::"TeamRole",
              false,
              'all'::"TeamNotificationMode",
              NULL,
              ${createdAt}::timestamp(3),
              ${createdAt}::timestamp(3)
            FROM unnest(${publicTeamIds}::text[]) AS circle(team_id)
            JOIN "member" AS m ON m."organizationId" = ${orgId} AND m."deactivated" = false
            ON CONFLICT ("teamId", "memberId") DO NOTHING
          `,
        )
        .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(publicTeamIds)));
      yield* db
        .$executeRaw(
          Prisma.sql`
            INSERT INTO "TeamMember"
              ("id", "teamId", "memberId", "role", "disabled", "notificationMode", "joinedAt", "createdAt", "updatedAt")
            SELECT
              source.team_id || '_' || source.member_id,
              source.team_id,
              source.member_id,
              'member'::"TeamRole",
              false,
              'all'::"TeamNotificationMode",
              ${createdAt}::timestamp(3),
              ${createdAt}::timestamp(3),
              ${createdAt}::timestamp(3)
            FROM (
              SELECT DISTINCT v.team_id, m."id" AS member_id
              FROM unnest(
                ${Array.map(sourceMembers, ({ teamId }) => teamId)}::text[],
                ${Array.map(sourceMembers, ({ sourceUserId }) => sourceUserId)}::text[]
              ) AS v(team_id, source_user_id)
              JOIN "ChatImportPerson" AS p
                ON p."importId" = ${importId} AND p."sourceUserId" = v.source_user_id
              JOIN "member" AS m
                ON m."id" = p."matchedMemberId"
                AND m."organizationId" = ${orgId}
                AND m."deactivated" = false
            ) AS source
            ON CONFLICT ("teamId", "memberId") DO UPDATE SET "joinedAt" = EXCLUDED."joinedAt"
            WHERE "TeamMember"."joinedAt" IS NULL
          `,
        )
        .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(sourceMembers)));

      const linked = yield* db.$executeRaw(Prisma.sql`
        UPDATE "ChatImportGroup" AS g
        SET "teamId" = link.team_id, "updatedAt" = (now() AT TIME ZONE 'UTC')
        FROM unnest(${groupIds}::text[], ${teamIds}::text[]) AS link(group_id, team_id)
        WHERE g."id" = link.group_id AND g."importId" = ${importId} AND g."teamId" IS NULL
      `);

      if (linked !== circles.length) {
        return yield* new SlackCircleChunkConflict({ importId, reason: "groupLinked" });
      }

      yield* db.$executeRaw(Prisma.sql`
        UPDATE "ChatImport" SET "updatedAt" = (now() AT TIME ZONE 'UTC') WHERE "id" = ${importId}
      `);
    }),
    { timeout: Duration.toMillis(CREATE_CIRCLES_TRANSACTION_TIMEOUT) },
  );
});
