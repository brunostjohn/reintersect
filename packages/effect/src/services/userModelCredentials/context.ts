import type { ModelProvider } from "@reintersect/database";
import type {
  LocalModelCredentialsStaleError,
  LocalModelCredentialsUnreadableError,
  UserModelCredentialsAdapterError,
  UserModelCredentialsProviderError,
} from "#errors/index";
import type { ModelDetails } from "#schema/index";
import type {
  AllModelAuthTypes,
  AllPossibleModelAuthTypesWithIgnoredDBAKeys,
  BeginOauthOptions,
  CompletedOauth,
  CompleteOauthOptions,
  DeviceAuthProgress,
  FetchAccountUsageOptions,
  GetCredentialsOptions,
  ListAccountsOptions,
  MarkLimitedOptions,
  MarkRevokedOptions,
  ModelAccount,
  OauthReturn,
  OnlyOauthModelProvider,
  PollDeviceAuthOptions,
  RecordUsageOptions,
  SpecificsWithoutDBAKeys,
  UsageSnapshot,
} from "#types/modelAuth";
import { Context, type Effect, type Option } from "effect";

export class UserModelCredentialsProvider extends Context.Tag("UserModelCredentialsProvider")<
  UserModelCredentialsProvider,
  {
    getCredentials: <MP extends ModelProvider>(
      options: GetCredentialsOptions<MP>,
    ) => Effect.Effect<
      Option.Option<AllPossibleModelAuthTypesWithIgnoredDBAKeys<MP>>,
      | UserModelCredentialsProviderError
      | UserModelCredentialsAdapterError
      | LocalModelCredentialsStaleError
      | LocalModelCredentialsUnreadableError,
      never
    >;
    listAccounts: <MP extends ModelProvider>(
      options: ListAccountsOptions<MP>,
    ) => Effect.Effect<
      readonly ModelAccount[],
      | UserModelCredentialsProviderError
      | UserModelCredentialsAdapterError
      | LocalModelCredentialsStaleError
      | LocalModelCredentialsUnreadableError,
      never
    >;
    recordUsage: (
      options: RecordUsageOptions,
    ) => Effect.Effect<void, UserModelCredentialsProviderError, never>;
    markLimited: (
      options: MarkLimitedOptions,
    ) => Effect.Effect<void, UserModelCredentialsProviderError, never>;
    markRevoked: (
      options: MarkRevokedOptions,
    ) => Effect.Effect<void, UserModelCredentialsProviderError, never>;
    fetchAccountUsage: <MP extends ModelProvider>(
      options: FetchAccountUsageOptions<MP>,
    ) => Effect.Effect<
      Option.Option<UsageSnapshot>,
      | UserModelCredentialsProviderError
      | UserModelCredentialsAdapterError
      | LocalModelCredentialsStaleError
      | LocalModelCredentialsUnreadableError,
      never
    >;
    refreshAccountIdentity: <MP extends ModelProvider>(
      options: FetchAccountUsageOptions<MP>,
    ) => Effect.Effect<
      boolean,
      | UserModelCredentialsProviderError
      | UserModelCredentialsAdapterError
      | LocalModelCredentialsStaleError
      | LocalModelCredentialsUnreadableError,
      never
    >;
    beginOauth: <MP extends OnlyOauthModelProvider<keyof AllModelAuthTypes>>(
      options: BeginOauthOptions<MP>,
    ) => Effect.Effect<
      OauthReturn,
      UserModelCredentialsProviderError | UserModelCredentialsAdapterError,
      never
    >;
    completeOauth: <MP extends OnlyOauthModelProvider<keyof AllModelAuthTypes>>(
      options: CompleteOauthOptions<MP>,
    ) => Effect.Effect<
      CompletedOauth,
      UserModelCredentialsProviderError | UserModelCredentialsAdapterError,
      never
    >;
    pollDeviceAuth: <MP extends OnlyOauthModelProvider<keyof AllModelAuthTypes>>(
      options: PollDeviceAuthOptions<MP>,
    ) => Effect.Effect<
      DeviceAuthProgress,
      UserModelCredentialsProviderError | UserModelCredentialsAdapterError,
      never
    >;
    listModels: <MP extends ModelProvider>(
      provider: MP,
      specifics: SpecificsWithoutDBAKeys<MP>,
    ) => Effect.Effect<
      readonly ModelDetails[],
      UserModelCredentialsProviderError | UserModelCredentialsAdapterError,
      never
    >;
  }
>() {}
