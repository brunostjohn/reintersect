import { PrismaService } from "@reintersect/database";
import { generateInviteCode, REFERRAL_CODE_MAX_USES } from "@reintersect/effect/workspaceAccess";
import { Effect, Schedule, Schema } from "effect";
import { DbError } from "#errors/index";

class ReferralCodeTakenError extends Schema.TaggedError<ReferralCodeTakenError>()(
  "ReferralCodeTakenError",
  {},
) {}

const dbFailure = (message: string) => () => new DbError({ message });

export const ensureReferralCode = Effect.fn("workspaceAccess.ensureReferralCode")(function* (
  organizationId: string,
) {
  const db = yield* PrismaService;

  const hasReferralCode = db.inviteCode.count({ where: { organizationId } }).pipe(
    Effect.map((codes) => codes > 0),
    Effect.mapError(dbFailure("Failed to read the referral code")),
  );

  if (yield* hasReferralCode) return;

  yield* Effect.gen(function* () {
    const code = yield* generateInviteCode;

    const created = yield* db.inviteCode
      .createMany({
        data: [{ code, organizationId, maxUses: REFERRAL_CODE_MAX_USES }],
        skipDuplicates: true,
      })
      .pipe(Effect.mapError(dbFailure("Failed to create the referral code")));

    if (created.count === 0 && !(yield* hasReferralCode)) {
      return yield* new ReferralCodeTakenError();
    }
  }).pipe(
    Effect.retry({
      schedule: Schedule.once,
      while: (error) => error._tag === "ReferralCodeTakenError",
    }),
    Effect.catchTag("ReferralCodeTakenError", dbFailure("Every drawn referral code was taken")),
  );
});
