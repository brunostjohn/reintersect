import type {
  AllModelAuthTypes,
  BeginOauthOptions,
  CompleteOauthOptions,
  GetCredentialsOptions,
  OnlyOauthModelProvider,
  PollDeviceAuthOptions,
  Specifics,
  SpecificsWithoutDBAKeys,
} from "#types/modelAuth";
import { HttpClient } from "@effect/platform";
import { type ModelProvider, PrismaService } from "@reintersect/database";
import { Effect, Layer, Option } from "effect";
import {
  UserModelCredentialsAdapterError,
  UserModelCredentialsAdapterNotFoundCause,
  UserModelCredentialsProviderDBConnectionCause,
  UserModelCredentialsProviderError,
} from "#errors/index";
import { RedisClientService } from "#services/redis";
import { getAdapter, resolveAdapter } from "#services/userModelCredentials/adapters/index";
import { startFlow } from "#services/userModelCredentials/beginFlow";
import { completePasteFlow, pollDeviceFlow } from "#services/userModelCredentials/completeFlow";
import { UserModelCredentialsProvider } from "#services/userModelCredentials/context";
import {
  connectionHealthOf,
  recordRefreshFailure,
} from "#services/userModelCredentials/persistCredentials";
import {
  modelProviderToInclude,
  modelProviderToSpecificsKey,
} from "#services/userModelCredentials/utils";
import { logAndIgnoreFailure } from "#utils/logAndIgnoreFailure";

export const Live = Layer.effect(
  UserModelCredentialsProvider,
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const redis = yield* RedisClientService;
    const client = yield* HttpClient.HttpClient;

    const services = Layer.mergeAll(
      Layer.succeed(HttpClient.HttpClient, client),
      Layer.succeed(PrismaService, db),
      Layer.succeed(RedisClientService, redis),
    );

    return {
      beginOauth: Effect.fn("UserModelCredentials.Live.beginOauth")(function* <
        MP extends OnlyOauthModelProvider<keyof AllModelAuthTypes>,
      >({ userId, credentialsType, preferredFlow }: BeginOauthOptions<MP>) {
        const adapter = yield* resolveAdapter<MP>(credentialsType);

        const flow = yield* startFlow({
          provider: credentialsType,
          userId,
          adapter,
          preferredFlow,
        }).pipe(Effect.provide(services));

        return { flow };
      }),
      completeOauth: Effect.fn("UserModelCredentials.Live.completeOauth")(function* <
        MP extends OnlyOauthModelProvider<keyof AllModelAuthTypes>,
      >({ userId, grant, credentialsType }: CompleteOauthOptions<MP>) {
        const adapter = yield* resolveAdapter<MP>(credentialsType);

        return yield* completePasteFlow({
          provider: credentialsType,
          userId,
          adapter,
          grant,
        }).pipe(Effect.provide(services));
      }),
      pollDeviceAuth: Effect.fn("UserModelCredentials.Live.pollDeviceAuth")(function* <
        MP extends OnlyOauthModelProvider<keyof AllModelAuthTypes>,
      >({ userId, credentialsType }: PollDeviceAuthOptions<MP>) {
        const adapter = yield* resolveAdapter<MP>(credentialsType);

        return yield* pollDeviceFlow({
          provider: credentialsType,
          userId,
          adapter,
        }).pipe(Effect.provide(services));
      }),
      getCredentials: Effect.fn("UserModelCredentials.Live.getCredentials")(function* <
        MP extends ModelProvider,
      >({ userId, credentialsType }: GetCredentialsOptions<MP>) {
        const adapter = yield* resolveAdapter<MP>(credentialsType);

        const credentialsMaybe = yield* db.thirdPartyModelAuth
          .findFirst({
            where: {
              userId,
              provider: credentialsType,
            },
            ...modelProviderToInclude(credentialsType),
          })
          .pipe(
            Effect.map(Option.fromNullable),
            Effect.catchTags({
              PrismaConnectionError: (e) =>
                Effect.fail(
                  new UserModelCredentialsProviderError({
                    cause: new UserModelCredentialsProviderDBConnectionCause({
                      originalError: Option.some(e),
                    }),
                  }),
                ),
            }),
          );

        if (Option.isNone(credentialsMaybe)) return Option.none();

        const credentials = credentialsMaybe.value;

        const modelProviderSpecificsKey = modelProviderToSpecificsKey<MP>(credentials.provider);

        const modelProviderSpecifics = credentials[modelProviderSpecificsKey] as Specifics<MP>;

        const { refreshed, specifics } = yield* adapter
          .refreshTokenIfExpired(modelProviderSpecifics)
          .pipe(
            Effect.provide(services),
            Effect.tapError(() =>
              recordRefreshFailure({ userId, provider: credentialsType }).pipe(
                Effect.provide(services),
                logAndIgnoreFailure({ label: "userModelCredentials.recordRefreshFailure" }),
              ),
            ),
          );

        if (refreshed) {
          yield* db.thirdPartyModelAuth
            .update({
              where: {
                id: credentials.id,
                userId,
                provider: credentialsType,
              },
              data: {
                [modelProviderSpecificsKey]: specifics,
                ...connectionHealthOf(specifics),
                refreshFailedAt: null,
              },
            })
            .pipe(
              Effect.mapError(
                (e) =>
                  new UserModelCredentialsProviderError({
                    cause: new UserModelCredentialsProviderDBConnectionCause({
                      originalError: Option.some(e),
                    }),
                  }),
              ),
            );
        }

        return Option.some({
          ...(specifics as Specifics<MP>),
          type: credentials.provider as MP,
          id: credentials.id,
        });
      }),
      listModels: Effect.fn("UserModelCredentials.Live.listModels")(function* <
        MP extends ModelProvider,
      >(provider: MP, specifics: SpecificsWithoutDBAKeys<MP>) {
        const adapter = yield* getAdapter<MP>(provider).pipe(
          Effect.catchTags({
            NoSuchElementException: (e) =>
              Effect.fail(
                new UserModelCredentialsAdapterError({
                  cause: new UserModelCredentialsAdapterNotFoundCause({
                    originalError: Option.some(e),
                  }),
                }),
              ),
          }),
        );

        return yield* adapter
          .listModels(specifics)
          .pipe(Effect.provideService(HttpClient.HttpClient, client));
      }),
    };
  }),
);
