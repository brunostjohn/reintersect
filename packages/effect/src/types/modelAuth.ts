import type {
  AnthropicClaudeCodeAuth,
  ModelProvider,
  OpenAICodexAuth,
} from "@reintersect/database";
import type { PKCE } from "#schema/index";
import type { AuthorizationGrant } from "#schema/authorizationGrant";
import type { SetupFlow, SetupFlowKind } from "#schema/modelSetupFlow";

export type AllModelAuthTypes = {
  [ModelProvider.OpenAICodex]: {
    type: OpenAICodexAuth;
    specifics: "codexProviderSpecifics";
    tokenType: "oauth";
  };
  [ModelProvider.AnthropicClaudeCode]: {
    type: AnthropicClaudeCodeAuth;
    specifics: "anthropicClaudeCodeProviderSpecifics";
    tokenType: "oauth";
  };
};

export type ModelAuthType = OpenAICodexAuth | AnthropicClaudeCodeAuth;

export type ModelAuthTokenType = "oauth" | "apiKey";

export type ModelAuthDBAKeys =
  | "auth"
  | "authId"
  | "createdAt"
  | "updatedAt"
  | "metadata"
  | "id"
  | "type"
  | "revokedAt";

export type ModelAuthTypeWithIgnoredDBAKeys<T extends keyof AllModelAuthTypes> = Omit<
  AllModelAuthTypes[T]["type"],
  ModelAuthDBAKeys
>;

export type AllPossibleModelAuthTypesWithIgnoredDBAKeys<MP extends ModelProvider> = {
  type: MP;
  id: string;
} & ModelAuthTypeWithIgnoredDBAKeys<MP>;

export type ModelProviderToSpecificsKey<MP extends ModelProvider> =
  AllModelAuthTypes[MP]["specifics"];

export type PrismaJoinReturnType<MP extends ModelProvider> = {
  id: string;
  provider: MP;
} & Pick<AllModelAuthTypes[MP]["specifics"], keyof AllModelAuthTypes[MP]["specifics"]>;

export type GetSpecificsObject<MP extends ModelProvider> = AllModelAuthTypes[MP]["specifics"];

export type Specifics<MP extends ModelProvider> = AllModelAuthTypes[MP]["type"];

export type SpecificsWithoutDBAKeys<MP extends ModelProvider> = Omit<
  Specifics<MP>,
  ModelAuthDBAKeys
>;

export type SetupModelAuth<MP extends ModelProvider> =
  AllModelAuthTypes[MP]["tokenType"] extends "oauth"
    ? {
        authoriseUrl: URL;
        pkce: PKCE;
        state: string;
      }
    : {
        apiKey: string;
      };

export type OnlyOauthModelProvider<MP extends ModelProvider> =
  AllModelAuthTypes[MP]["tokenType"] extends "oauth" ? MP : never;
export type OnlyApiKeyModelProvider<MP extends ModelProvider> =
  AllModelAuthTypes[MP]["tokenType"] extends "apiKey" ? MP : never;

export type {
  CompletedOauth,
  DeviceAuthProgress,
  DeviceSetupFlow,
  PasteSetupFlow,
  SetupFlow,
  SetupFlowKind,
} from "#schema/modelSetupFlow";

export interface OauthReturn {
  readonly flow: SetupFlow;
}

export interface CompleteOauthOptions<MP extends OnlyOauthModelProvider<keyof AllModelAuthTypes>> {
  credentialsType: MP;
  userId: string;
  grant: AuthorizationGrant;
}

export interface BeginOauthOptions<MP extends OnlyOauthModelProvider<keyof AllModelAuthTypes>> {
  credentialsType: MP;
  userId: string;
  preferredFlow?: SetupFlowKind;
}

export interface PollDeviceAuthOptions<MP extends OnlyOauthModelProvider<keyof AllModelAuthTypes>> {
  credentialsType: MP;
  userId: string;
}

export interface GetCredentialsOptions<MP extends ModelProvider> {
  userId: string;
  credentialsType: MP;
}
