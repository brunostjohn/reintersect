import type {
  AllModelAuthTypes,
  BeginOauthOptions,
  CompleteOauthOptions,
  GetCredentialsOptions,
  ModelAuthTypeWithIgnoredDBAKeys,
  OnlyOauthModelProvider,
  PollDeviceAuthOptions,
  SpecificsWithoutDBAKeys,
} from "#types/modelAuth";
import { HttpClient } from "@effect/platform";
import { type ModelProvider, PrismaService } from "@reintersect/database";
import { Effect, Layer, Option } from "effect";
import {
  UserModelCredentialsAdapterError,
  UserModelCredentialsAdapterNotFoundCause,
} from "#errors/index";
import { RedisClientService } from "#services/redis";
import { getAdapter, resolveAdapter } from "#services/userModelCredentials/adapters/index";
import { startFlow } from "#services/userModelCredentials/beginFlow";
import { completePasteFlow, pollDeviceFlow } from "#services/userModelCredentials/completeFlow";
import { UserModelCredentialsProvider } from "#services/userModelCredentials/context";
import { readCredentials } from "#services/userModelCredentials/readCredentials";
import { refreshCredentials } from "#services/userModelCredentials/refreshCredentials";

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

        const stored = yield* readCredentials({ userId, provider: credentialsType }).pipe(
          Effect.provide(services),
        );

        if (Option.isNone(stored)) return Option.none();

        const shouldRefresh = yield* adapter.needsRefresh(stored.value.specifics);

        const specifics = shouldRefresh
          ? (yield* refreshCredentials({
              userId,
              provider: credentialsType,
              adapter,
              specifics: stored.value.specifics,
            }).pipe(Effect.provide(services))).specifics
          : stored.value.specifics;

        return Option.some({
          ...(specifics as ModelAuthTypeWithIgnoredDBAKeys<MP>),
          type: stored.value.provider,
          id: stored.value.id,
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
