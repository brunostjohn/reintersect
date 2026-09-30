import type { LocalModelCredentials } from "@reintersect/database/localModelCredentials";
import type { ModelDetails } from "#schema/index";
import type { UserModelCredentialsAdapter } from "#services/userModelCredentials/adapters/index";
import type {
  GetCredentialsOptions,
  ListAccountsOptions,
  ModelAccount,
  ModelAuthTypeWithIgnoredDBAKeys,
  SpecificsWithoutDBAKeys,
} from "#types/modelAuth";
import { HttpClient } from "@effect/platform";
import { ModelProvider } from "@reintersect/database";
import { readLocalModelCredentials } from "@reintersect/database/localModelCredentials";
import { Array, Effect, HashMap, Layer, Match, Option, Ref } from "effect";
import {
  LocalModelCredentialsStaleError,
  LocalModelCredentialsUnreadableError,
} from "#errors/index";
import { resolveAdapter } from "#services/userModelCredentials/adapters/index";
import { UserModelCredentialsProvider } from "#services/userModelCredentials/context";

export interface LocalUserModelCredentialsOptions {
  readonly read?: () => Promise<LocalModelCredentials>;
}

export interface LocalModelCredentialsDescription {
  readonly source: "keychain" | "file" | "absent";
  readonly expiresAt: Date | null;
  readonly stale: boolean;
}

const readSources = (read: () => Promise<LocalModelCredentials>) =>
  Effect.tryPromise({
    try: () => read(),
    catch: (error) =>
      new LocalModelCredentialsUnreadableError({
        reason: error instanceof Error ? error.message : "unknown source failure",
      }),
  });

interface LocalModelCredentialsSource {
  readonly read: Effect.Effect<LocalModelCredentials, LocalModelCredentialsUnreadableError>;
  readonly reread: Effect.Effect<LocalModelCredentials, LocalModelCredentialsUnreadableError>;
}

const makeLocalModelCredentialsSource = (
  read: () => Promise<LocalModelCredentials>,
): LocalModelCredentialsSource => {
  const state = Ref.unsafeMake(Option.none<LocalModelCredentials>());
  const gate = Effect.unsafeMakeSemaphore(1);
  const load = readSources(read).pipe(
    Effect.tap((credentials) => Ref.set(state, Option.some(credentials))),
  );

  return {
    read: gate.withPermits(1)(
      Ref.get(state).pipe(
        Effect.flatMap(Option.match({ onNone: () => load, onSome: Effect.succeed })),
      ),
    ),
    reread: gate.withPermits(1)(load),
  };
};

const providerSpecifics = <MP extends ModelProvider>(
  credentials: LocalModelCredentials,
  provider: MP,
) =>
  Match.value<ModelProvider>(provider).pipe(
    Match.when(Match.is(ModelProvider.OpenAICodex), () => credentials.codex),
    Match.when(Match.is(ModelProvider.AnthropicClaudeCode), () => credentials.claudeCode),
    Match.exhaustive,
  ) as unknown as Option.Option<SpecificsWithoutDBAKeys<MP>>;

const localAccountId = (provider: ModelProvider) => `local:${provider}`;

const localAccount = (provider: ModelProvider) =>
  ({
    id: localAccountId(provider),
    provider,
    createdAt: new Date(0),
    refreshFailedAt: Option.none(),
    limitedUntil: Option.none(),
    session: Option.none(),
    weekly: Option.none(),
    usingExtraUsage: false,
    usageObservedAt: Option.none(),
    kind: Option.none(),
    scoped: [],
  }) satisfies ModelAccount;

const providerSource = (credentials: LocalModelCredentials, provider: ModelProvider) =>
  Match.value<ModelProvider>(provider).pipe(
    Match.when(Match.is(ModelProvider.OpenAICodex), () => credentials.sources.codex),
    Match.when(Match.is(ModelProvider.AnthropicClaudeCode), () => credentials.sources.claudeCode),
    Match.exhaustive,
  );

const describeProvider = Effect.fn("UserModelCredentials.Local.describeProvider")(function* (
  credentials: LocalModelCredentials,
  provider: ModelProvider,
) {
  const adapter = yield* resolveAdapter(provider);
  const stored = providerSpecifics(credentials, provider);

  const stale = yield* Option.match(stored, {
    onNone: () => Effect.succeed(false),
    onSome: (specifics) => adapter.needsRefresh(specifics),
  });

  return {
    source: providerSource(credentials, provider),
    expiresAt: Option.getOrNull(Option.map(stored, (specifics) => specifics.expiresAt)),
    stale,
  } satisfies LocalModelCredentialsDescription;
});

const describeSources = Effect.fn("UserModelCredentials.Local.describe")(function* (
  source: LocalModelCredentialsSource,
) {
  const credentials = yield* source.read;

  return {
    AnthropicClaudeCode: yield* describeProvider(credentials, ModelProvider.AnthropicClaudeCode),
    OpenAICodex: yield* describeProvider(credentials, ModelProvider.OpenAICodex),
  };
});

interface RereadOptions<MP extends ModelProvider> {
  readonly adapter: UserModelCredentialsAdapter<ModelProvider>;
  readonly provider: MP;
  readonly source: LocalModelCredentialsSource;
}

const rereadSpecifics = Effect.fn("UserModelCredentials.Local.rereadSpecifics")(function* <
  MP extends ModelProvider,
>({ adapter, provider, source }: RereadOptions<MP>) {
  const rescanned = yield* source.reread;

  const reread = providerSpecifics(rescanned, provider);

  if (Option.isNone(reread)) {
    return yield* new LocalModelCredentialsStaleError({ provider });
  }
  if (yield* adapter.needsRefresh(reread.value)) {
    return yield* new LocalModelCredentialsStaleError({ provider });
  }

  return reread.value;
});

const localProviderLayer = (source: LocalModelCredentialsSource) =>
  Layer.effect(
    UserModelCredentialsProvider,
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient;

      const listings = yield* Ref.make(HashMap.empty<ModelProvider, readonly ModelDetails[]>());

      return {
        getCredentials: Effect.fn("UserModelCredentials.Local.getCredentials")(function* <
          MP extends ModelProvider,
        >({ credentialsType }: GetCredentialsOptions<MP>) {
          const adapter = yield* resolveAdapter<MP>(credentialsType);
          const current = yield* source.read;

          const stored = providerSpecifics(current, credentialsType);

          if (Option.isNone(stored)) return Option.none();

          const stale = yield* adapter.needsRefresh(stored.value);

          const specifics = stale
            ? yield* rereadSpecifics({ adapter, provider: credentialsType, source })
            : stored.value;

          return Option.some({
            ...(specifics as ModelAuthTypeWithIgnoredDBAKeys<MP>),
            type: credentialsType,
            id: localAccountId(credentialsType),
          });
        }),
        listAccounts: Effect.fn("UserModelCredentials.Local.listAccounts")(function* ({
          credentialsType,
        }: ListAccountsOptions<ModelProvider>) {
          const current = yield* source.read;

          return Array.fromOption(
            Option.as(providerSpecifics(current, credentialsType), localAccount(credentialsType)),
          );
        }),
        recordUsage: () => Effect.void,
        markLimited: () => Effect.void,
        markRevoked: () => Effect.void,
        fetchAccountUsage: () => Effect.succeed(Option.none()),
        refreshAccountIdentity: () => Effect.succeed(false),
        listModels: Effect.fn("UserModelCredentials.Local.listModels")(function* <
          MP extends ModelProvider,
        >(provider: MP, specifics: SpecificsWithoutDBAKeys<MP>) {
          const adapter = yield* resolveAdapter<MP>(provider);
          const memoised = yield* Ref.get(listings);

          const cached = HashMap.get(memoised, provider);

          if (Option.isSome(cached)) return cached.value;

          const models = yield* adapter
            .listModels(specifics)
            .pipe(Effect.provideService(HttpClient.HttpClient, client));

          yield* Ref.update(listings, (cache) =>
            HashMap.set<ModelProvider, readonly ModelDetails[]>(cache, provider, models),
          );

          return models;
        }),
        beginOauth: () => Effect.die(new Error("beginOauth is unavailable on local credentials")),
        completeOauth: () =>
          Effect.die(new Error("completeOauth is unavailable on local credentials")),
        pollDeviceAuth: () =>
          Effect.die(new Error("pollDeviceAuth is unavailable on local credentials")),
      };
    }),
  );

export const makeLocalUserModelCredentials = (options?: LocalUserModelCredentialsOptions) => {
  const source = makeLocalModelCredentialsSource(options?.read ?? readLocalModelCredentials);

  return { layer: localProviderLayer(source), describe: describeSources(source) };
};

export type LocalModelCredentialsDescribe = ReturnType<
  typeof makeLocalUserModelCredentials
>["describe"];

const localUserModelCredentials = makeLocalUserModelCredentials();

export const LocalUserModelCredentialsLive = localUserModelCredentials.layer;

export const describeLocalModelCredentials = localUserModelCredentials.describe;
