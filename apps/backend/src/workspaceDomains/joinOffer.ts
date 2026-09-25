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
import { ensureOrganizationMember, findActiveMembership } from "#workspaceDomains/ensureMember";
import { DomainJoinUnavailable } from "#workspaceDomains/errors";
import { completeMemberJoin } from "#workspaceDomains/memberJoin";

const UNAVAILABLE_MESSAGE = "This workspace is no longer open to joining by email domain.";

const lastOrgKey = (userId: string) => `reintersect::{better-auth}::lastOrg::${userId}`;

const orgForUserKey = (organizationId: string, userId: string) =>
  `${buildScopedKey("reintersect::{orgForUser}")}::${organizationId}::${userId}`;

export interface DomainJoinOffer {
  readonly organizationId: string;
  readonly name: string;
  readonly logo: string | null;
  readonly imageTransformedAt: number | null;
  readonly memberCount: number;
}

interface DomainJoinOfferOptions {
  readonly userId: string;
  readonly email: string;
}

interface JoinOfferWorkspace {
  readonly id: string;
  readonly name: string;
  readonly logo: string | null;
  readonly imageTransformedAt: Date | null;
}

const buildDomainJoinOffer = Effect.fn("workspaceDomains.buildDomainJoinOffer")(function* (
  workspace: JoinOfferWorkspace,
) {
  const db = yield* PrismaService;

  const memberCount = yield* db.member
    .count({ where: { organizationId: workspace.id, deactivated: false } })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to count workspace members" })));

  return {
    organizationId: workspace.id,
    name: workspace.name,
    logo: workspace.logo,
    imageTransformedAt: workspace.imageTransformedAt?.getTime() ?? null,
    memberCount,
  };
});

export const findDomainJoinOffer = Effect.fn("workspaceDomains.findDomainJoinOffer")(function* ({
  email,
  userId,
}: DomainJoinOfferOptions) {
  const db = yield* PrismaService;

  const workspace = yield* findAutoJoinWorkspaceForEmail(email);

  if (Option.isNone(workspace)) {
    return Option.none<DomainJoinOffer>();
  }

  const organizationId = workspace.value.id;

  const membership = yield* db.member
    .findFirst({
      where: { organizationId, userId, deactivated: false },
      select: { id: true },
    })
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.mapError(() => new DbError({ message: "Failed to check workspace membership" })),
    );

  if (Option.isSome(membership)) {
    return Option.none<DomainJoinOffer>();
  }

  const dismissal = yield* db.workspaceDomainJoinDismissal
    .findUnique({
      where: { userId_organizationId: { organizationId, userId } },
      select: { id: true },
    })
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.mapError(() => new DbError({ message: "Failed to check the dismissed join offer" })),
    );

  if (Option.isSome(dismissal)) {
    return Option.none<DomainJoinOffer>();
  }

  const billable = yield* assertCurrentBillableSubscriptionRow(organizationId).pipe(
    Effect.as(true),
    Effect.tapError((cause) =>
      Effect.logDebug("Skipped the domain join offer because the workspace is not billable", {
        cause,
        organizationId,
        userId,
      }),
    ),
    Effect.orElseSucceed(() => false),
  );

  if (!billable) {
    return Option.none<DomainJoinOffer>();
  }

  return Option.some<DomainJoinOffer>(yield* buildDomainJoinOffer(workspace.value));
});

export const findDismissedDomainJoinOffer = Effect.fn(
  "workspaceDomains.findDismissedDomainJoinOffer",
)(function* ({ email, userId }: DomainJoinOfferOptions) {
  const db = yield* PrismaService;

  const workspace = yield* findAutoJoinWorkspaceForEmail(email);

  if (Option.isNone(workspace)) {
    return Option.none<DomainJoinOffer>();
  }

  const dismissal = yield* db.workspaceDomainJoinDismissal
    .findUnique({
      where: { userId_organizationId: { organizationId: workspace.value.id, userId } },
      select: { id: true },
    })
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.mapError(() => new DbError({ message: "Failed to check the dismissed join offer" })),
    );

  if (Option.isNone(dismissal)) {
    return Option.none<DomainJoinOffer>();
  }

  return Option.some<DomainJoinOffer>(yield* buildDomainJoinOffer(workspace.value));
});

interface DismissDomainJoinOfferOptions {
  readonly userId: string;
  readonly organizationId: string;
}

export const dismissDomainJoinOffer = Effect.fn("workspaceDomains.dismissDomainJoinOffer")(
  function* ({ organizationId, userId }: DismissDomainJoinOfferOptions) {
    const db = yield* PrismaService;

    const now = yield* DateTime.now;

    yield* db.workspaceDomainJoinDismissal
      .upsert({
        where: { userId_organizationId: { organizationId, userId } },
        create: { organizationId, userId, dismissedAt: DateTime.toDateUtc(now) },
        update: { dismissedAt: DateTime.toDateUtc(now) },
        select: { id: true },
      })
      .pipe(Effect.mapError(() => new DbError({ message: "Failed to dismiss the join offer" })));
  },
);

interface RestoreDomainJoinOfferOptions {
  readonly userId: string;
  readonly organizationId: string;
}

export const restoreDomainJoinOffer = Effect.fn("workspaceDomains.restoreDomainJoinOffer")(
  function* ({ organizationId, userId }: RestoreDomainJoinOfferOptions) {
    const db = yield* PrismaService;

    yield* db.workspaceDomainJoinDismissal
      .deleteMany({ where: { organizationId, userId } })
      .pipe(Effect.mapError(() => new DbError({ message: "Failed to restore the join offer" })));
  },
);

interface AcceptDomainJoinOfferOptions extends DomainJoinOfferOptions {
  readonly organizationId: string;
  readonly headers?: EffectHeaders.Headers;
}

export const acceptDomainJoinOffer = Effect.fn("workspaceDomains.acceptDomainJoinOffer")(
  function* ({ email, headers, organizationId, userId }: AcceptDomainJoinOfferOptions) {
    const auth = yield* BetterAuth;
    const analytics = yield* AnalyticsService;
    const kv = yield* KeyValueStore.KeyValueStore;
    const redis = yield* RedisClientService;

    const now = yield* DateTime.now;

    const existing = yield* findActiveMembership({ organizationId, userId });

    const joined = yield* Option.match(existing, {
      onSome: (memberId) => Effect.succeed({ memberId, created: false }),
      onNone: () =>
        Effect.gen(function* () {
          const offer = yield* findDomainJoinOffer({ email, userId });

          if (!Option.exists(offer, (open) => open.organizationId === organizationId)) {
            return yield* new DomainJoinUnavailable({
              message: UNAVAILABLE_MESSAGE,
              organizationId,
            });
          }

          return yield* ensureOrganizationMember({ organizationId, role: "member", userId });
        }),
    });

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
        join_kind: "prompt",
        target_member_id: joined.memberId,
        $set_once: { first_workspace_member_created_at: DateTime.toDateUtc(now) },
      })
      .pipe(Effect.when(() => joined.created));

    return { memberId: joined.memberId };
  },
);
