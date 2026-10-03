import type { PlannedCircle } from "#slackImport/createCirclesSlugs";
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

export const writeCircleChunk = Effect.fn("slackImport.writeCircleChunk")(function* ({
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

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.circles.chunk": circles.length,
    "slack_import.circles.public": publicTeamIds.length,
  });

  yield* db.$transaction(
    Effect.gen(function* () {
      const slugTaken = yield* db.team.count({
        where: { orgId, slug: { in: Array.map(circles, ({ slug }) => slug) } },
      });

      if (slugTaken > 0) {
        return yield* new SlackCircleChunkConflict({ importId, reason: "slugTaken" });
      }

      yield* db.team.createMany({
        data: Array.map(circles, ({ teamId, name, emoji, slug, visibility }) => ({
          id: teamId,
          name,
          emoji,
          slug,
          visibility,
          orgId,
          createdAt,
          postCount: 0,
          eventCount: 0,
        })),
      });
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
              ("id", "teamId", "memberId", "role", "disabled", "notificationMode", "createdAt", "updatedAt")
            SELECT
              circle.team_id || '_' || m."id",
              circle.team_id,
              m."id",
              'member'::"TeamRole",
              false,
              'all'::"TeamNotificationMode",
              ${createdAt}::timestamp(3),
              ${createdAt}::timestamp(3)
            FROM unnest(${publicTeamIds}::text[]) AS circle(team_id)
            JOIN "member" AS m ON m."organizationId" = ${orgId} AND m."deactivated" = false
            ON CONFLICT ("teamId", "memberId") DO NOTHING
          `,
        )
        .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(publicTeamIds)));

      const linked = yield* db.$executeRaw(Prisma.sql`
        UPDATE "SlackImportGroup" AS g
        SET "teamId" = link.team_id, "updatedAt" = (now() AT TIME ZONE 'UTC')
        FROM unnest(${groupIds}::text[], ${teamIds}::text[]) AS link(group_id, team_id)
        WHERE g."id" = link.group_id AND g."importId" = ${importId} AND g."teamId" IS NULL
      `);

      if (linked !== circles.length) {
        return yield* new SlackCircleChunkConflict({ importId, reason: "groupLinked" });
      }

      yield* db.$executeRaw(Prisma.sql`
        UPDATE "SlackImport" SET "updatedAt" = (now() AT TIME ZONE 'UTC') WHERE "id" = ${importId}
      `);
    }),
    { timeout: Duration.toMillis(CREATE_CIRCLES_TRANSACTION_TIMEOUT) },
  );
});
