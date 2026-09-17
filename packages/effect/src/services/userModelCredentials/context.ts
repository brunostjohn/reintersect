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
  GetCredentialsOptions,
  OauthReturn,
  OnlyOauthModelProvider,
  PollDeviceAuthOptions,
  SpecificsWithoutDBAKeys,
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
