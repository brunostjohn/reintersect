import type {
  AnthropicClaudeCodeAuth,
  ModelAccountKind,
  ModelProvider,
  OpenAICodexAuth,
} from "@reintersect/database";
import type { AuthorizationGrant } from "#schema/authorizationGrant";
import type { PKCE } from "#schema/index";
import type { SetupFlow, SetupFlowKind } from "#schema/modelSetupFlow";
import { Data, type Option } from "effect";

export type CredentialOwner = Data.TaggedEnum<{
  User: { readonly userId: string };
  Workspace: { readonly organizationId: string };
}>;

export const CredentialOwner = Data.taggedEnum<CredentialOwner>();

export const credentialOwnerWhere = (owner: CredentialOwner) =>
  CredentialOwner.$match(owner, {
    User: ({ userId }) => ({ userId }),
    Workspace: ({ organizationId }) => ({ organizationId }),
  });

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
  owner: CredentialOwner;
  connectedByMemberId: Option.Option<string>;
  grant: AuthorizationGrant;
}

export interface BeginOauthOptions<MP extends OnlyOauthModelProvider<keyof AllModelAuthTypes>> {
  credentialsType: MP;
  userId: string;
  owner: CredentialOwner;
  preferredFlow?: SetupFlowKind;
}

export interface PollDeviceAuthOptions<MP extends OnlyOauthModelProvider<keyof AllModelAuthTypes>> {
  credentialsType: MP;
  userId: string;
  owner: CredentialOwner;
  connectedByMemberId: Option.Option<string>;
}

export interface GetCredentialsOptions<MP extends ModelProvider> {
  owner: CredentialOwner;
  credentialsType: MP;
  accountId: string;
}

export interface ListAccountsOptions<MP extends ModelProvider> {
  owner: CredentialOwner;
  credentialsType: MP;
}

export interface UsageWindow {
  readonly usedPercent: number;
  readonly resetsAt: Option.Option<Date>;
}

export interface ScopedUsage {
  readonly family: string;
  readonly label: string;
  readonly usedPercent: number;
  readonly resetsAt: Option.Option<Date>;
}

export interface UsageSnapshot {
  readonly session: Option.Option<UsageWindow>;
  readonly weekly: Option.Option<UsageWindow>;
  readonly scoped: readonly ScopedUsage[];
  readonly usingExtraUsage: boolean;
  readonly planType: Option.Option<string>;
}

export interface AccountScopedLimit {
  readonly family: string;
  readonly label: string;
  readonly usedPercent: Option.Option<number>;
  readonly resetsAt: Option.Option<Date>;
  readonly limitedUntil: Option.Option<Date>;
}

export interface ModelAccount {
  readonly id: string;
  readonly provider: ModelProvider;
  readonly createdAt: Date;
  readonly refreshFailedAt: Option.Option<Date>;
  readonly limitedUntil: Option.Option<Date>;
  readonly session: Option.Option<UsageWindow>;
  readonly weekly: Option.Option<UsageWindow>;
  readonly usingExtraUsage: boolean;
  readonly usageObservedAt: Option.Option<Date>;
  readonly kind: Option.Option<ModelAccountKind>;
  readonly scoped: readonly AccountScopedLimit[];
}

export interface AccountIdentity {
  readonly organizationId: Option.Option<string>;
  readonly organizationName: Option.Option<string>;
  readonly kind: Option.Option<ModelAccountKind>;
  readonly planType: Option.Option<string>;
  readonly planName: Option.Option<string>;
}

export interface FetchAccountUsageOptions<MP extends ModelProvider> {
  owner: CredentialOwner;
  credentialsType: MP;
  accountId: string;
}

export interface RecordUsageOptions {
  readonly owner: CredentialOwner;
  readonly accountId: string;
  readonly usage: UsageSnapshot;
  readonly clearsLimit: boolean;
  readonly throttled: boolean;
}

export interface MarkLimitedOptions {
  readonly owner: CredentialOwner;
  readonly accountId: string;
  readonly until: Date;
  readonly family: Option.Option<string>;
}

export interface MarkRevokedOptions {
  readonly owner: CredentialOwner;
  readonly accountId: string;
}
