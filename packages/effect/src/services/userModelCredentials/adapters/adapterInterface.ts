import type { HttpClient } from "@effect/platform";
import type { ModelProvider } from "@reintersect/database";
import type { Effect } from "effect";
import type { UserModelCredentialsAdapterError } from "#errors/index";
import type { PKCE } from "#schema/index";
import type { SpecificsWithoutDBAKeys } from "#types/modelAuth";

export interface UserModelCredentialsAdapter<MP extends ModelProvider> {
  buildAuthorizeUrl: (
    pkce: PKCE,
    state: string,
  ) => Effect.Effect<URL, UserModelCredentialsAdapterError>;
  completeCallback: (
    callbackUrl: URL,
    pkce: PKCE,
    state: string,
  ) => Effect.Effect<
    SpecificsWithoutDBAKeys<MP>,
    UserModelCredentialsAdapterError,
    HttpClient.HttpClient
  >;
  refreshTokenIfExpired: (
    specifics: SpecificsWithoutDBAKeys<MP>,
  ) => Effect.Effect<
    { refreshed: boolean; specifics: SpecificsWithoutDBAKeys<MP> },
    UserModelCredentialsAdapterError,
    HttpClient.HttpClient
  >;
}
