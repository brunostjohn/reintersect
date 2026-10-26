import type { RedeemInviteCodeOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { AnalyticsService } from "@reintersect/effect/services";
import { normalizeInviteCode } from "@reintersect/effect/workspaceAccess";
import { Clock, Config, Effect, Option, String } from "effect";
import { DbError, InviteCodeInvalidError } from "#errors/index";
import { scheduleWaitlistStreamEvent } from "./streamEvent";

const dbFailure = (message: string) => () => new DbError({ message });

const invalidCode = (reason: InviteCodeInvalidError["reason"]) =>
  new InviteCodeInvalidError({ reason });

interface ClaimInviteCodeOptions {
  readonly userId: string;
  readonly email: string;
  readonly code: string;
}

const claimInviteCode = Effect.fn("workspaceAccess.claimInviteCode")(function* ({
  userId,
  email,
  code,
}: ClaimInviteCodeOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const found = yield* db.inviteCode
    .findUnique({
      where: { code },
      select: {
        id: true,
        expiresAt: true,
        revokedAt: true,
        organization: { select: { id: true, name: true } },
      },
    })
    .pipe(Effect.mapError(dbFailure("Failed to read the invite code")));
  const inviteCode = yield* Option.fromNullable(found).pipe(
    Option.filter((row) => row.revokedAt === null),
    Effect.catchTag("NoSuchElementException", () => invalidCode("not_found")),
  );

  if (Option.exists(Option.fromNullable(inviteCode.expiresAt), (at) => at.getTime() <= now)) {
    return yield* invalidCode("expired");
  }

  const referrer = Option.fromNullable(inviteCode.organization);
  const ownMemberships = yield* Effect.transposeMapOption(referrer, (organization) =>
    db.member.count({ where: { organizationId: organization.id, userId } }),
  ).pipe(Effect.mapError(dbFailure("Failed to read the referring workspace")));

  if (Option.exists(ownMemberships, (count) => count > 0)) {
    return yield* invalidCode("own_workspace");
  }

  const claimed = yield* db
    .$executeRaw(
      Prisma.sql`UPDATE "invite_code"
        SET "useCount" = "useCount" + 1, "updatedAt" = (now() AT TIME ZONE 'UTC')
        WHERE "id" = ${inviteCode.id}
          AND ("maxUses" IS NULL OR "useCount" < "maxUses")
          AND ("expiresAt" IS NULL OR "expiresAt" > (now() AT TIME ZONE 'UTC'))
          AND "revokedAt" IS NULL`,
    )
    .pipe(Effect.mapError(dbFailure("Failed to claim the invite code")));

  if (claimed === 0) return yield* invalidCode("used_up");

  const via = Option.match(referrer, {
    onNone: () => "invite_code" as const,
    onSome: () => "referral" as const,
  });
  const user = yield* db.user
    .findUniqueOrThrow({ where: { id: userId }, select: { name: true } })
    .pipe(Effect.mapError(dbFailure("Failed to read the redeeming user")));
  const normalizedEmail = String.toLowerCase(email);
  const approval = {
    accepted: true,
    acceptedAt: new Date(now),
    approvedVia: via,
    inviteCodeId: inviteCode.id,
    userId,
  };

  const waitlist = yield* db.waitlist
    .upsert({
      where: { email: normalizedEmail },
      create: { ...approval, email: normalizedEmail, source: "app", name: user.name },
      update: approval,
      select: { id: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to approve the waitlist entry")));

  return { waitlistId: waitlist.id, inviteCodeId: inviteCode.id, via, referrer };
});

export const redeemInviteCode = Effect.fn("workspaceAccess.redeemInviteCode")(function* ({
  userId,
  email,
  rawCode,
}: RedeemInviteCodeOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const code = yield* normalizeInviteCode(rawCode).pipe(
    Effect.catchTag("NoSuchElementException", () => invalidCode("not_found")),
  );

  if (code === "1337") {
    const stage = yield* Config.string("APP_STAGE").pipe(Config.withDefault(""), Effect.orDie);

    if (stage !== "local-dev") return yield* invalidCode("not_found");

    yield* db.inviteCode
      .upsert({
        where: { code },
        create: { code, maxUses: null },
        update: {},
      })
      .pipe(Effect.mapError(dbFailure("Failed to prepare the local development invite code")));
  }

  const redemption = yield* db.$transaction(claimInviteCode({ userId, email, code }));

  yield* scheduleWaitlistStreamEvent({
    waitlistId: redemption.waitlistId,
    event: {
      _tag: "approved",
      ...Option.match(redemption.referrer, {
        onNone: () => ({ via: "invite_code" as const, code }),
        onSome: ({ name }) => ({ via: "referral" as const, referringWorkspaceName: name }),
      }),
    },
  });
  yield* analytics.forSubject({ userId }).capture(
    "invite_code_redeemed",
    Option.match(redemption.referrer, {
      onNone: () => ({ code_kind: "admin" as const }),
      onSome: ({ id }) => ({ code_kind: "referral" as const, referring_workspace_id: id }),
    }),
  );

  return {
    via: redemption.via,
    inviteCodeId: redemption.inviteCodeId,
    organizationId: Option.map(redemption.referrer, ({ id }) => id),
  };
});
