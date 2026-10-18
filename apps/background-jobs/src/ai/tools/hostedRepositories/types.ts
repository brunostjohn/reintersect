import type { ConversationType } from "@reintersect/database";
import type { HostedRepositoryProviderName } from "@reintersect/database/agentTranscript";
import type { HostedRepositoryKind, VercelSandboxInstance } from "@reintersect/effect/services";
import type { Effect } from "effect";
import type { TurnUser } from "#ai/agentTurnContext";
import type { CodingConversationContextValue } from "#ai/tools/coding/context";

export type AgentRepositoryKind = Extract<HostedRepositoryKind, "AppSource">;

export interface HostedRepositoryTurnValue {
  readonly agentKind: ConversationType;
}

export interface ListHostedRepositoriesRequest {
  readonly kind?: AgentRepositoryKind;
  readonly appId?: string;
}

export interface CreateHostedRepositoryRequest {
  readonly kind: AgentRepositoryKind;
  readonly appId?: string;
  readonly name?: string;
  readonly path: string;
  readonly message?: string;
  readonly provider?: HostedRepositoryProviderName;
}

export interface SandboxFolderOptions {
  readonly sandbox: VercelSandboxInstance;
  readonly path: string;
}

export interface CloneHostedRepositoryRequest {
  readonly repositoryId: string;
  readonly path?: string;
}

export interface PullHostedRepositoryRequest {
  readonly repositoryId: string;
  readonly path: string;
}

export interface PushHostedRepositoryRequest extends PullHostedRepositoryRequest {
  readonly message?: string;
}

export interface LoadHostedRepositoryToolsOptions extends HostedRepositoryTurnValue {
  readonly enabled: boolean;
  readonly user: TurnUser;
  readonly coding: CodingConversationContextValue;
  readonly semaphore: Effect.Semaphore;
}
