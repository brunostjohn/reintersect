import type { ModelProvider } from "@reintersect/database";
import type { SpecificsWithoutDBAKeys } from "#types/modelAuth";
import { PrismaService } from "@reintersect/database";
import { Clock, Effect, Option, pipe } from "effect";
import {
  UserModelCredentialsProviderDBConnectionCause,
  UserModelCredentialsProviderError,
} from "#errors/index";
import {
  modelProviderToInclude,
  modelProviderToSpecificsKey,
} from "#services/userModelCredentials/utils";

const UNUSED_ID = "NEVER_SHOULD_BE_USED";

const dbFailure = (error: unknown) =>
  new UserModelCredentialsProviderError({
    cause: new UserModelCredentialsProviderDBConnectionCause({
      originalError: Option.some(error),
    }),
  });

export const connectionHealthOf = <MP extends ModelProvider>(
  specifics: SpecificsWithoutDBAKeys<MP>,
) => ({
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

  const specificsKey = modelProviderToSpecificsKey<MP>(provider);

  const existing = yield* db.thirdPartyModelAuth
    .findFirst({
      where: { userId, provider },
      ...modelProviderToInclude(provider),
    })
    .pipe(Effect.mapError(dbFailure), Effect.map(Option.fromNullable));

  const id = pipe(
    existing,
    Option.map((credentials) => credentials.id),
    Option.getOrElse(() => UNUSED_ID),
  );

  const specificsId = pipe(
    existing,
    Option.map((credentials) => credentials[specificsKey]?.id),
    Option.andThen(Option.fromNullable),
    Option.getOrElse(() => UNUSED_ID),
  );

  const connectOrCreate = {
    connectOrCreate: {
      where: { id: specificsId },
      create: { ...specifics },
    },
  };

  const health = {
    ...connectionHealthOf(specifics),
    refreshFailedAt: null,
  };

  yield* db.thirdPartyModelAuth
    .upsert({
      where: { id, userId, provider },
      update: { ...health, [specificsKey]: connectOrCreate },
      create: { userId, provider, ...health, [specificsKey]: connectOrCreate },
    })
    .pipe(Effect.mapError(dbFailure));
});
