import type { HttpClient } from "@effect/platform";
import type { ModelProvider } from "@reintersect/database";
import type { Effect } from "effect";
import type { UserModelCredentialsAdapterError } from "#errors/index";
import type { AuthorizationGrant } from "#schema/authorizationGrant";
import type { ModelDetails, PKCE } from "#schema/index";
import type { PasteCallback } from "#schema/modelSetupFlow";
import type {
  DevicePollResult,
  DeviceUserCode,
} from "#services/userModelCredentials/adapters/codex/deviceAuth";
import type { SpecificsWithoutDBAKeys } from "#types/modelAuth";

type AdapterEffect<A> = Effect.Effect<A, UserModelCredentialsAdapterError, HttpClient.HttpClient>;

export interface DeviceAuthCapability<MP extends ModelProvider> {
  requestUserCode: () => AdapterEffect<DeviceUserCode>;
  pollUserCode: (deviceAuthId: string, userCode: string) => AdapterEffect<DevicePollResult>;
  completeAuthorization: (
    authorizationCode: string,
    codeVerifier: string,
  ) => AdapterEffect<SpecificsWithoutDBAKeys<MP>>;
}

export interface UserModelCredentialsAdapter<MP extends ModelProvider> {
  buildAuthorizeUrl: (
    pkce: PKCE,
    state: string,
  ) => Effect.Effect<URL, UserModelCredentialsAdapterError>;
  completeCallback: (
    grant: AuthorizationGrant,
    verifier: string,
    state: string,
  ) => AdapterEffect<SpecificsWithoutDBAKeys<MP>>;
  readonly needsRefresh: (specifics: SpecificsWithoutDBAKeys<MP>) => Effect.Effect<boolean>;
  refreshTokenIfExpired: (
    specifics: SpecificsWithoutDBAKeys<MP>,
  ) => AdapterEffect<{ refreshed: boolean; specifics: SpecificsWithoutDBAKeys<MP> }>;
  readonly pasteCallback: PasteCallback;
  readonly deviceAuth?: DeviceAuthCapability<MP>;
  readonly listModels: (
    specifics: SpecificsWithoutDBAKeys<MP>,
  ) => Effect.Effect<
    readonly ModelDetails[],
    UserModelCredentialsAdapterError,
    HttpClient.HttpClient
  >;
}
