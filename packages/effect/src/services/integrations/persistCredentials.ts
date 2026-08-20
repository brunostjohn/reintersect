import type { IntegrationProvider } from "@reintersect/database";
import type {
  IntegrationAccountIdentity,
  IntegrationSpecificsWithoutDBKeys,
} from "#types/integrations";
import { PrismaService } from "@reintersect/database";
import { Clock, Effect } from "effect";
import { specificsCreate, specificsUpsert } from "#services/integrations/specificsWrite";
import { dbFailure } from "#services/integrations/utils";

export const connectionHealthOf = <P extends IntegrationProvider>(
  specifics: IntegrationSpecificsWithoutDBKeys<P>,
  identity: IntegrationAccountIdentity,
) => ({
  accountLabel: identity.accountLabel,
  accountExternalId: identity.accountExternalId,
  tokenExpiresAt:
    "expiresAt" in specifics && specifics.expiresAt instanceof Date ? specifics.expiresAt : null,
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

export interface PersistCredentialsOptions<P extends IntegrationProvider> {
  readonly memberId: string;
  readonly provider: P;
  readonly specifics: IntegrationSpecificsWithoutDBKeys<P>;
  readonly identity: IntegrationAccountIdentity;
}

export const persistCredentials = Effect.fn("integrations.persistCredentials")(function* <
  P extends IntegrationProvider,
>({ memberId, provider, specifics, identity }: PersistCredentialsOptions<P>) {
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

export interface UpdateSpecificsOptions<P extends IntegrationProvider> {
  readonly connectionId: string;
  readonly provider: P;
  readonly specifics: IntegrationSpecificsWithoutDBKeys<P>;
}

export const updateSpecifics = Effect.fn("integrations.updateSpecifics")(function* <
  P extends IntegrationProvider,
>({ connectionId, provider, specifics }: UpdateSpecificsOptions<P>) {
  const db = yield* PrismaService;

  const tokenExpiresAt =
    "expiresAt" in specifics && specifics.expiresAt instanceof Date ? specifics.expiresAt : null;

  yield* db.integrationConnection
    .update({
      where: { id: connectionId },
      data: {
        tokenExpiresAt,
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
