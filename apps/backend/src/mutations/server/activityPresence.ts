import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { ACTIVE_WRITE_THROTTLE, AWAY_AFTER } from "@reintersect/effect/schema";
import { Duration, Effect, Option } from "effect";

const AWAY_AFTER_SECONDS = Duration.toSeconds(AWAY_AFTER);

const ACTIVE_WRITE_THROTTLE_SECONDS = Duration.toSeconds(ACTIVE_WRITE_THROTTLE);

export const touchMemberActivity = Effect.fn("activity.touchMemberActivity")(function* (
  memberId: string,
) {
  const db = yield* Effect.serviceOption(PrismaService);

  if (Option.isNone(db)) return;

  yield* db.value
    .$executeRaw(Prisma.sql`
      INSERT INTO "MemberActivityState" ("memberId", "lastActiveAt", "createdAt", "updatedAt")
      VALUES (
        ${memberId},
        (now() AT TIME ZONE 'UTC'),
        (now() AT TIME ZONE 'UTC'),
        (now() AT TIME ZONE 'UTC')
      )
      ON CONFLICT ("memberId") DO UPDATE SET
        "awayStartedAt" = CASE
          WHEN "MemberActivityState"."lastActiveAt"
            <= EXCLUDED."lastActiveAt" - make_interval(secs => ${AWAY_AFTER_SECONDS}::double precision)
          THEN "MemberActivityState"."lastActiveAt"
          ELSE "MemberActivityState"."awayStartedAt"
        END,
        "awayEndedAt" = CASE
          WHEN "MemberActivityState"."lastActiveAt"
            <= EXCLUDED."lastActiveAt" - make_interval(secs => ${AWAY_AFTER_SECONDS}::double precision)
          THEN EXCLUDED."lastActiveAt"
          ELSE "MemberActivityState"."awayEndedAt"
        END,
        "lastActiveAt" = EXCLUDED."lastActiveAt",
        "updatedAt" = EXCLUDED."updatedAt"
      WHERE "MemberActivityState"."lastActiveAt"
        < EXCLUDED."lastActiveAt" - make_interval(secs => ${ACTIVE_WRITE_THROTTLE_SECONDS}::double precision)
    `)
    .pipe(
      Effect.catchAll((cause) =>
        Effect.logWarning("Skipped a member activity watermark write", { cause }),
      ),
    );
});
