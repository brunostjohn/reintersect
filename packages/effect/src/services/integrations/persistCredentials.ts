import type {
  AnyIntegrationSpecifics,
  IntegrationAccountIdentity,
  MemberIntegrationProvider,
} from "#types/integrations";
import { PrismaService } from "@reintersect/database";
import { Clock, Effect, Option } from "effect";
import { integrationToolkitSlug } from "#schema/integrations";
import { AnalyticsService } from "#services/analytics/index";
import { dbFailure } from "#services/integrations/failures";
import { sealIntegrationSecrets } from "#services/integrations/secrets";
import { specificsCreate, specificsUpsert } from "#services/integrations/specificsWrite";
import { tokenExpiryOf } from "#services/integrations/utils";

export const connectionHealthOf = (
  specifics: AnyIntegrationSpecifics,
  identity: IntegrationAccountIdentity,
) => ({
  accountLabel: identity.accountLabel,
  accountExternalId: identity.accountExternalId,
  tokenExpiresAt: tokenExpiryOf(specifics),
});

export interface RecordRefreshFailureOptions {
  readonly memberId: string;
  readonly provider: MemberIntegrationProvider;
  readonly reason: string;
}

export const recordRefreshFailure = Effect.fn("integrations.recordRefreshFailure")(function* ({
  memberId,
  provider,
  reason,
}: RecordRefreshFailureOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const now = yield* Clock.currentTimeMillis;

  const stamped = yield* db.integrationConnection
    .updateMany({
      where: { memberId, provider, refreshFailedAt: null },
      data: { refreshFailedAt: new Date(now) },
    })
    .pipe(Effect.mapError(dbFailure));

  if (stamped.count === 0) return;

  const member = yield* db.member
    .findUnique({ where: { id: memberId }, select: { organizationId: true, userId: true } })
    .pipe(Effect.mapError(dbFailure), Effect.map(Option.fromNullable));

  yield* Option.match(member, {
    onNone: () => Effect.void,
    onSome: ({ organizationId, userId }) =>
      analytics
        .forSubject({ memberId, orgId: organizationId, userId })
        .capture("connection_refresh_failed", {
          toolkit_slug: integrationToolkitSlug(provider),
          scope: "member",
          reason:
            reason === "IntegrationProviderRejectedGrantCause"
              ? "reauthentication_required"
              : "provider_unavailable",
        }),
  });
});

export interface PersistCredentialsOptions {
  readonly memberId: string;
  readonly provider: MemberIntegrationProvider;
  readonly specifics: AnyIntegrationSpecifics;
  readonly identity: IntegrationAccountIdentity;
}

export const persistCredentials = Effect.fn("integrations.persistCredentials")(function* ({
  memberId,
  provider,
  specifics,
  identity,
}: PersistCredentialsOptions) {
  const db = yield* PrismaService;

  const sealed = yield* sealIntegrationSecrets(
    { tier: "member", ownerId: memberId, provider },
    specifics,
  );
  const health = { ...connectionHealthOf(specifics, identity), refreshFailedAt: null };

  return yield* db.integrationConnection
    .upsert({
      where: { memberId_provider: { memberId, provider } },
      update: { ...health, ...specificsUpsert(provider, sealed) },
      create: { memberId, provider, ...health, ...specificsCreate(provider, sealed) },
    })
    .pipe(Effect.mapError(dbFailure));
});

export interface UpdateSpecificsOptions {
  readonly connectionId: string;
  readonly memberId: string;
  readonly provider: MemberIntegrationProvider;
  readonly specifics: AnyIntegrationSpecifics;
}

export const updateSpecifics = Effect.fn("integrations.updateSpecifics")(function* ({
  connectionId,
  memberId,
  provider,
  specifics,
}: UpdateSpecificsOptions) {
  const db = yield* PrismaService;

  const sealed = yield* sealIntegrationSecrets(
    { tier: "member", ownerId: memberId, provider },
    specifics,
  );

  yield* db.integrationConnection
    .update({
      where: { id: connectionId },
      data: {
        tokenExpiresAt: tokenExpiryOf(specifics),
        refreshFailedAt: null,
        ...specificsUpsert(provider, sealed),
      },
    })
    .pipe(Effect.mapError(dbFailure));
});

export interface RecordComposioAccountOptions {
  readonly connectionId: string;
  readonly composioConnectedAccountId: string;
}

export const recordComposioAccount = Effect.fn("integrations.recordComposioAccount")(function* ({
  connectionId,
  composioConnectedAccountId,
}: RecordComposioAccountOptions) {
  const db = yield* PrismaService;

  yield* db.integrationConnection
    .update({ where: { id: connectionId }, data: { composioConnectedAccountId } })
    .pipe(Effect.mapError(dbFailure));
});
