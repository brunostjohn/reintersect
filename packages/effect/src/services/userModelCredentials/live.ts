import type {
  AllModelAuthTypes,
  AllPossibleModelAuthTypesWithIgnoredDBAKeys,
  BeginOauthOptions,
  CompleteOauthOptions,
  GetCredentialsOptions,
  OnlyOauthModelProvider,
  Specifics,
} from "#types/modelAuth";
import { HttpClient } from "@effect/platform";
import { type ModelProvider, PrismaService } from "@reintersect/database";
import { Duration, Effect, Layer, Option } from "effect";
import {
  UserModelCredentialsAdapterError,
  UserModelCredentialsAdapterNotFoundCause,
  UserModelCredentialsFailedToGeneratePKCECause,
  UserModelCredentialsProviderDBConnectionCause,
  UserModelCredentialsProviderError,
  UserModelCredentialsProviderStateNotFoundCause,
  UserModelCredentialsRedisCause,
} from "#errors/index";
import { RedisClientService } from "#services/redis";
import { getAdapter } from "#services/userModelCredentials/adapters/index";
import { UserModelCredentialsProvider } from "#services/userModelCredentials/context";
import {
  modelProviderToInclude,
  modelProviderToSpecificsKey,
} from "#services/userModelCredentials/utils";
import { generatePkce, generateState } from "#utils/pkce";

export const Live = Layer.effect(
  UserModelCredentialsProvider,
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const redis = yield* RedisClientService;
    const client = yield* HttpClient.HttpClient;

    return {
      beginOauth: Effect.fn("UserModelCredentials.Live.beginOauth")(function* <
        MP extends OnlyOauthModelProvider<keyof AllModelAuthTypes>,
      >({ userId, credentialsType }: BeginOauthOptions<MP>) {
        const adapter = yield* getAdapter<MP>(credentialsType).pipe(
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

        const pkce = yield* generatePkce.pipe(
          Effect.mapError(
            (e) =>
              new UserModelCredentialsProviderError({
                cause: new UserModelCredentialsFailedToGeneratePKCECause({
                  originalError: Option.some(e),
                }),
              }),
          ),
        );
        const state = generateState();

        const authoriseUrl = yield* adapter.buildAuthorizeUrl(pkce, state);

        yield* redis
          .set(`reintersect::model::${credentialsType}::setup::{${userId}}`, state, {
            expire: Duration.days(1),
          })
          .pipe(
            Effect.mapError(
              (e) =>
                new UserModelCredentialsProviderError({
                  cause: new UserModelCredentialsRedisCause({
                    originalError: Option.some(e),
                  }),
                }),
            ),
          );

        return {
          authoriseUrl,
          pkce,
          state,
        };
      }),
      completeOauth: Effect.fn("UserModelCredentials.Live.completeOauth")(function* <
        MP extends OnlyOauthModelProvider<keyof AllModelAuthTypes>,
      >({ userId, pkce, callbackUrl, credentialsType }: CompleteOauthOptions<MP>) {
        const adapter = yield* getAdapter<MP>(credentialsType).pipe(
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

        const state = yield* redis
          .get(`reintersect::model::${credentialsType}::setup::{${userId}}`)
          .pipe(
            Effect.mapError(
              (e) =>
                new UserModelCredentialsProviderError({
                  cause: new UserModelCredentialsRedisCause({
                    originalError: Option.some(e),
                  }),
                }),
            ),
            Effect.andThen(Option.fromNullable),
            Effect.mapError(
              (e) =>
                new UserModelCredentialsProviderError({
                  cause: new UserModelCredentialsProviderStateNotFoundCause({
                    originalError: Option.some(e),
                  }),
                }),
            ),
          );

        const specifics = yield* adapter
          .completeCallback(callbackUrl, pkce, state)
          .pipe(Effect.provide(Layer.succeed(HttpClient.HttpClient, client)));

        const specificsKey = modelProviderToSpecificsKey<MP>(credentialsType);

        const { id } = yield* db.thirdPartyModelAuth
          .findFirst({
            where: {
              userId,
              provider: credentialsType,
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
            Effect.andThen((v) => v ?? { id: undefined }),
          );

        yield* db.thirdPartyModelAuth
          .upsert({
            where: {
              id,
              userId,
              provider: credentialsType,
            },
            update: {
              [specificsKey]: specifics,
            },
            create: {
              userId,
              provider: credentialsType,
              [specificsKey]: specifics,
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

        yield* redis.delete(`reintersect::model::${credentialsType}::setup::{${userId}}`).pipe(
          Effect.mapError(
            (e) =>
              new UserModelCredentialsProviderError({
                cause: new UserModelCredentialsRedisCause({
                  originalError: Option.some(e),
                }),
              }),
          ),
        );
      }),
      getCredentials: Effect.fn("UserModelCredentials.Live.getCredentials")(function* <
        MP extends ModelProvider,
      >({ userId, credentialsType }: GetCredentialsOptions<MP>) {
        const adapter = yield* getAdapter<MP>(credentialsType).pipe(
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

        if (Option.isNone(credentialsMaybe)) {
          return Option.none<AllPossibleModelAuthTypesWithIgnoredDBAKeys<MP>>();
        }

        const credentials = credentialsMaybe.value;

        const modelProviderSpecificsKey = modelProviderToSpecificsKey<MP>(credentials.provider);

        const modelProviderSpecifics = credentials[modelProviderSpecificsKey] as Specifics<MP>;

        const { refreshed, specifics } = yield* adapter
          .refreshTokenIfExpired(modelProviderSpecifics)
          .pipe(Effect.provide(Layer.succeed(HttpClient.HttpClient, client)));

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
    };
  }),
);
