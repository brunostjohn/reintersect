import type { ModelProvider } from "@reintersect/database";
import type { SpecificsWithoutDBAKeys } from "#types/modelAuth";
import { PrismaService } from "@reintersect/database";
import { Clock, Effect } from "effect";
import { specificsCreate, specificsUpsert } from "#services/userModelCredentials/specificsWrite";
import { dbFailure } from "#services/userModelCredentials/utils";

const connectionHealthOf = <MP extends ModelProvider>(specifics: SpecificsWithoutDBAKeys<MP>) => ({
  accountEmail:
    "email" in specifics && typeof specifics.email === "string" ? specifics.email : null,
  tokenExpiresAt:
    "expiresAt" in specifics && specifics.expiresAt instanceof Date ? specifics.expiresAt : null,
});

export interface RecordRefreshFailureOptions<MP extends ModelProvider> {
  readonly userId: string;
  readonly provider: MP;
}

export const recordRefreshFailure = Effect.fn("UserModelCredentials.recordRefreshFailure")(
  function* <MP extends ModelProvider>({ userId, provider }: RecordRefreshFailureOptions<MP>) {
    const db = yield* PrismaService;

    const now = yield* Clock.currentTimeMillis;

    yield* db.thirdPartyModelAuth
      .updateMany({
        where: { userId, provider },
        data: { refreshFailedAt: new Date(now) },
      })
      .pipe(Effect.mapError(dbFailure));
  },
);

export interface PersistCredentialsOptions<MP extends ModelProvider> {
  readonly userId: string;
  readonly provider: MP;
  readonly specifics: SpecificsWithoutDBAKeys<MP>;
}

export const persistCredentials = Effect.fn("UserModelCredentials.persistCredentials")(function* <
  MP extends ModelProvider,
>({ userId, provider, specifics }: PersistCredentialsOptions<MP>) {
  const db = yield* PrismaService;

  const health = {
    ...connectionHealthOf(specifics),
    refreshFailedAt: null,
  };

  yield* db.thirdPartyModelAuth
    .upsert({
      where: { userId_provider: { userId, provider } },
      update: { ...health, ...specificsUpsert(provider, specifics) },
      create: { userId, provider, ...health, ...specificsCreate(provider, specifics) },
    })
    .pipe(Effect.mapError(dbFailure));
});

export interface UpdateSpecificsOptions<MP extends ModelProvider> {
  readonly userId: string;
  readonly provider: MP;
  readonly specifics: SpecificsWithoutDBAKeys<MP>;
}

export const updateSpecifics = Effect.fn("UserModelCredentials.updateSpecifics")(function* <
  MP extends ModelProvider,
>({ userId, provider, specifics }: UpdateSpecificsOptions<MP>) {
  const db = yield* PrismaService;

  yield* db.thirdPartyModelAuth
    .update({
      where: { userId_provider: { userId, provider } },
      data: {
        ...connectionHealthOf(specifics),
        refreshFailedAt: null,
        ...specificsUpsert(provider, specifics),
      },
    })
    .pipe(Effect.mapError(dbFailure));
});
