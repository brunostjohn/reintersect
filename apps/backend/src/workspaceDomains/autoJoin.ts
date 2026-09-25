import type { Headers as EffectHeaders } from "@effect/platform";
import { KeyValueStore } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, buildScopedKey, RedisClientService } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { DateTime, Effect, Option } from "effect";
import { assertCurrentBillableSubscriptionRow } from "#billing/currentBillableSubscription";
import { DbError } from "#errors/index";
import { BetterAuth } from "#services/index";
import { findAutoJoinWorkspaceForEmail } from "#workspaceDomains/claims";
import { ensureOrganizationMember } from "#workspaceDomains/ensureMember";
import { completeMemberJoin } from "#workspaceDomains/memberJoin";

const lastOrgKey = (userId: string) => `reintersect::{better-auth}::lastOrg::${userId}`;

const orgForUserKey = (organizationId: string, userId: string) =>
  `${buildScopedKey("reintersect::{orgForUser}")}::${organizationId}::${userId}`;

interface AutoJoinByEmailOptions {
  readonly userId: string;
  readonly email: string;
  readonly headers?: EffectHeaders.Headers;
}

interface AutoJoinedMembership {
  readonly organizationId: string;
  readonly memberId: string;
}

export const autoJoinByEmail = Effect.fn("workspaceDomains.autoJoinByEmail")(function* ({
  email,
  headers,
  userId,
}: AutoJoinByEmailOptions) {
  const db = yield* PrismaService;
  const auth = yield* BetterAuth;
  const analytics = yield* AnalyticsService;
  const kv = yield* KeyValueStore.KeyValueStore;
  const redis = yield* RedisClientService;

  const now = yield* DateTime.now;

  const pendingInvite = yield* db.invitation
    .findFirst({
      where: { email, status: "pending", expiresAt: { gt: DateTime.toDateUtc(now) } },
      select: { id: true },
    })
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.mapError(() => new DbError({ message: "Failed to check pending invites" })),
    );

  if (Option.isSome(pendingInvite)) {
    return Option.none<AutoJoinedMembership>();
  }

  const workspace = yield* findAutoJoinWorkspaceForEmail(email);

  if (Option.isNone(workspace)) {
    return Option.none<AutoJoinedMembership>();
  }

  const organizationId = workspace.value.id;

  const billable = yield* assertCurrentBillableSubscriptionRow(organizationId).pipe(
    Effect.as(true),
    Effect.tapError((cause) =>
      Effect.logWarning("Skipped joining by domain because the workspace is not billable", {
        cause,
        organizationId,
        userId,
      }),
    ),
    Effect.orElseSucceed(() => false),
  );

  if (!billable) {
    return Option.none<AutoJoinedMembership>();
  }

  const joined = yield* ensureOrganizationMember({ organizationId, role: "member", userId });

  yield* completeMemberJoin({
    memberId: joined.memberId,
    organizationId,
    userEmail: email,
    userId,
  });

  yield* auth.organisation.setActive({ organizationId }, headers);

  yield* redis.set(lastOrgKey(userId), organizationId).pipe(
    logAndIgnoreFailure({
      label: "Failed to remember the joined workspace for later sessions",
      context: { organizationId, userId },
    }),
  );

  yield* kv.remove(orgForUserKey(organizationId, userId)).pipe(
    logAndIgnoreFailure({
      label: "Failed to clear the cached workspace membership",
      context: { organizationId, userId },
    }),
  );

  yield* analytics
    .forSubject({ memberId: joined.memberId, orgId: organizationId, userId })
    .capture("workspace_member_auto_joined", {
      join_kind: "signup",
      target_member_id: joined.memberId,
      $set_once: { first_workspace_member_created_at: DateTime.toDateUtc(now) },
    })
    .pipe(Effect.when(() => joined.created));

  return Option.some<AutoJoinedMembership>({ memberId: joined.memberId, organizationId });
});
