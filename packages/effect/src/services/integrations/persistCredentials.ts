import type { IntegrationProvider } from "@reintersect/database";
import type { AnyIntegrationSpecifics, IntegrationAccountIdentity } from "#types/integrations";
import { PrismaService } from "@reintersect/database";
import { Clock, Effect } from "effect";
import { dbFailure } from "#services/integrations/failures";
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
  readonly provider: IntegrationProvider;
}

export const recordRefreshFailure = Effect.fn("integrations.recordRefreshFailure")(function* ({
  memberId,
  provider,
}: RecordRefreshFailureOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;

  yield* db.integrationConnection
    .updateMany({ where: { memberId, provider }, data: { refreshFailedAt: new Date(now) } })
    .pipe(Effect.mapError(dbFailure));
});

export interface PersistCredentialsOptions {
  readonly memberId: string;
  readonly provider: IntegrationProvider;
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

  const health = { ...connectionHealthOf(specifics, identity), refreshFailedAt: null };

  return yield* db.integrationConnection
    .upsert({
      where: { memberId_provider: { memberId, provider } },
      update: { ...health, ...specificsUpsert(provider, specifics) },
      create: { memberId, provider, ...health, ...specificsCreate(provider, specifics) },
    })
    .pipe(Effect.mapError(dbFailure));
});

export interface UpdateSpecificsOptions {
  readonly connectionId: string;
  readonly provider: IntegrationProvider;
  readonly specifics: AnyIntegrationSpecifics;
}

export const updateSpecifics = Effect.fn("integrations.updateSpecifics")(function* ({
  connectionId,
  provider,
  specifics,
}: UpdateSpecificsOptions) {
  const db = yield* PrismaService;

  yield* db.integrationConnection
    .update({
      where: { id: connectionId },
      data: {
        tokenExpiresAt: tokenExpiryOf(specifics),
        refreshFailedAt: null,
        ...specificsUpsert(provider, specifics),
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
