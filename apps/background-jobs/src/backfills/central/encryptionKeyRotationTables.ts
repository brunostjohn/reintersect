import type { SealedTable } from "./types";
import {
  AgentEnvironmentVariableSecrets,
  ChatImportTokens,
  CodingCommandEnvironments,
  DiscordConnectWebhookTokens,
  SlackConnectBotTokens,
} from "./encryptionKeyRotationAgentTables";
import {
  AppEnvVars,
  AppInstallConfigs,
  AppLifecycleDeliveries,
  AppSigningKeys,
} from "./encryptionKeyRotationAppTables";
import {
  MemberGithubTokens,
  MemberLinearTokens,
  WorkspaceGithubTokens,
  WorkspaceGranolaTokens,
  WorkspaceLinearTokens,
} from "./encryptionKeyRotationIntegrationTables";
import {
  McpClientRegistrations,
  McpConnectionCredentials,
  McpConnectorClientSecrets,
} from "./encryptionKeyRotationMcpTables";

export const SEALED_TABLES = [
  AgentEnvironmentVariableSecrets,
  CodingCommandEnvironments,
  ChatImportTokens,
  SlackConnectBotTokens,
  DiscordConnectWebhookTokens,
  AppSigningKeys,
  AppEnvVars,
  AppInstallConfigs,
  AppLifecycleDeliveries,
  McpConnectorClientSecrets,
  McpConnectionCredentials,
  McpClientRegistrations,
  WorkspaceGithubTokens,
  WorkspaceLinearTokens,
  WorkspaceGranolaTokens,
  MemberGithubTokens,
  MemberLinearTokens,
] as const satisfies ReadonlyArray<SealedTable>;
