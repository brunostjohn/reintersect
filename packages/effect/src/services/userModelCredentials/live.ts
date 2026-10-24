import type {
  AllModelAuthTypes,
  BeginOauthOptions,
  CompleteOauthOptions,
  FetchAccountUsageOptions,
  GetCredentialsOptions,
  ListAccountsOptions,
  MarkLimitedOptions,
  MarkRevokedOptions,
  ModelAuthTypeWithIgnoredDBAKeys,
  OnlyOauthModelProvider,
  PollDeviceAuthOptions,
  RecordUsageOptions,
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
import { markLimited, markRevoked, recordUsage } from "#services/userModelCredentials/accountState";
import { getAdapter, resolveAdapter } from "#services/userModelCredentials/adapters/index";
import { startFlow } from "#services/userModelCredentials/beginFlow";
import { completePasteFlow, pollDeviceFlow } from "#services/userModelCredentials/completeFlow";
import { UserModelCredentialsProvider } from "#services/userModelCredentials/context";
import { listAccounts } from "#services/userModelCredentials/listAccounts";
import {
  readFreshCredentials,
  refreshStoredIdentity,
} from "#services/userModelCredentials/storedCredentials";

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

    const getCredentials = Effect.fn("UserModelCredentials.Live.getCredentials")(function* <
      MP extends ModelProvider,
    >({ owner, credentialsType, accountId }: GetCredentialsOptions<MP>) {
      const adapter = yield* resolveAdapter<MP>(credentialsType);

      const stored = yield* readFreshCredentials({
        owner,
        provider: credentialsType,
        accountId,
        adapter,
      }).pipe(Effect.provide(services));

      return Option.map(stored, ({ id, specifics }) => ({
        ...(specifics as ModelAuthTypeWithIgnoredDBAKeys<MP>),
        type: credentialsType,
        id,
      }));
    });

    return {
      beginOauth: Effect.fn("UserModelCredentials.Live.beginOauth")(function* <
        MP extends OnlyOauthModelProvider<keyof AllModelAuthTypes>,
      >({ userId, owner, credentialsType, preferredFlow }: BeginOauthOptions<MP>) {
        const adapter = yield* resolveAdapter<MP>(credentialsType);

        const flow = yield* startFlow({
          provider: credentialsType,
          userId,
          owner,
          adapter,
          preferredFlow,
        }).pipe(Effect.provide(services));

        return { flow };
      }),
      completeOauth: Effect.fn("UserModelCredentials.Live.completeOauth")(function* <
        MP extends OnlyOauthModelProvider<keyof AllModelAuthTypes>,
      >({ userId, owner, connectedByMemberId, grant, credentialsType }: CompleteOauthOptions<MP>) {
        const adapter = yield* resolveAdapter<MP>(credentialsType);

        return yield* completePasteFlow({
          provider: credentialsType,
          userId,
          owner,
          connectedByMemberId,
          adapter,
          grant,
        }).pipe(Effect.provide(services));
      }),
      pollDeviceAuth: Effect.fn("UserModelCredentials.Live.pollDeviceAuth")(function* <
        MP extends OnlyOauthModelProvider<keyof AllModelAuthTypes>,
      >({ userId, owner, connectedByMemberId, credentialsType }: PollDeviceAuthOptions<MP>) {
        const adapter = yield* resolveAdapter<MP>(credentialsType);

        return yield* pollDeviceFlow({
          provider: credentialsType,
          userId,
          owner,
          connectedByMemberId,
          adapter,
        }).pipe(Effect.provide(services));
      }),
      getCredentials,
      listAccounts: (options: ListAccountsOptions<ModelProvider>) =>
        listAccounts(options).pipe(Effect.provideService(PrismaService, db)),
      recordUsage: (options: RecordUsageOptions) =>
        recordUsage(options).pipe(Effect.provideService(PrismaService, db)),
      markLimited: (options: MarkLimitedOptions) =>
        markLimited(options).pipe(Effect.provideService(PrismaService, db)),
      markRevoked: (options: MarkRevokedOptions) =>
        markRevoked(options).pipe(Effect.provideService(PrismaService, db)),
      fetchAccountUsage: Effect.fn("UserModelCredentials.Live.fetchAccountUsage")(function* <
        MP extends ModelProvider,
      >(options: FetchAccountUsageOptions<MP>) {
        const adapter = yield* resolveAdapter<MP>(options.credentialsType);
        const credentials = yield* getCredentials(options);

        if (Option.isNone(credentials)) return Option.none();

        return yield* adapter
          .fetchUsage(credentials.value)
          .pipe(Effect.provideService(HttpClient.HttpClient, client));
      }),
      refreshAccountIdentity: Effect.fn("UserModelCredentials.Live.refreshAccountIdentity")(
        function* <MP extends ModelProvider>({
          owner,
          credentialsType,
          accountId,
        }: FetchAccountUsageOptions<MP>) {
          const adapter = yield* resolveAdapter<MP>(credentialsType);

          return yield* refreshStoredIdentity({
            owner,
            provider: credentialsType,
            accountId,
            adapter,
          }).pipe(Effect.provide(services));
        },
      ),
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
