import type { HarnessV1 } from "@ai-sdk/harness";
import type { HarnessToolSpecsPayload, ModelProvider, PrismaService } from "@reintersect/database";
import type { MemberAgentConversationHarnessSession } from "@reintersect/database/generatedClient";
import type { HarnessAgent, HarnessAgentSession } from "@reintersect/effect/ai";
import type { HarnessAdapters, HarnessKind } from "@reintersect/effect/ai/harness";
import type {
  AiGenerationError,
  HarnessCredentialsMissingError,
  HarnessCredentialsStaleError,
  HarnessDisabledError,
  HarnessSandboxUnavailableError,
} from "@reintersect/effect/errors";
import type { ReasoningEffort } from "@reintersect/effect/schema";
import type {
  HarnessCredentialBrokerError,
  PosthogService,
  RedisClientService,
  UserModelCredentialsProvider,
  VercelSandboxError,
} from "@reintersect/effect/services";
import type { ToolSet } from "ai";
import type { Effect, Option, Scope } from "effect";
import type { TurnUser } from "#ai/agentTurnContext";
import type { CodingEnvironmentUnavailableError } from "#ai/tools/coding/errors";
import type { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import type { CodingWorkspace } from "#services/codingWorkspace";
import type { GithubCoding } from "#services/githubCoding";
import type { HarnessBackupScheduling } from "#services/harnessBackupScheduling";
import type { HarnessSessionBackup } from "#services/harnessSessionBackup";
import type { HarnessSessions } from "#services/harnessSessions";

export interface OpenHarnessTurnOptions {
  readonly conversationId: string;
  readonly user: TurnUser;
  readonly kind: HarnessKind;
  readonly modelId: string;
  readonly reasoningEffort?: ReasoningEffort;
  readonly tools: ToolSet;
  readonly instructionsForNewSession: string;
  readonly toolSpecsForNewSession: HarnessToolSpecsPayload;
  readonly streamId: string;
}

export interface HarnessTurn {
  readonly agent: HarnessAgent<HarnessV1, ToolSet>;
  readonly session: HarnessAgentSession;
  readonly secrets: ReadonlyArray<string>;
  readonly row: MemberAgentConversationHarnessSession;
  readonly provider: ModelProvider;
  readonly accountRowId: Option.Option<string>;
}

export type OpenHarnessTurnError =
  | HarnessDisabledError
  | HarnessSandboxUnavailableError
  | Exclude<
      Effect.Effect.Error<ReturnType<CodingWorkspace["sandbox"]>>,
      CodingEnvironmentUnavailableError
    >
  | Effect.Effect.Error<ReturnType<HarnessSessions["load"]>>
  | Effect.Effect.Error<ReturnType<HarnessSessions["create"]>>
  | Effect.Effect.Error<ReturnType<HarnessSessionBackup["restoreIfNeeded"]>>
  | HarnessCredentialsMissingError
  | HarnessCredentialsStaleError
  | Effect.Effect.Error<ReturnType<CodingEnvironmentVariables["personalAvailable"]>>
  | Effect.Effect.Error<ReturnType<CodingEnvironmentVariables["effective"]>>
  | VercelSandboxError
  | HarnessCredentialBrokerError
  | AiGenerationError;

export type OpenHarnessTurnServices =
  | CodingEnvironmentVariables
  | CodingWorkspace
  | GithubCoding
  | HarnessAdapters
  | HarnessBackupScheduling
  | HarnessSessionBackup
  | HarnessSessions
  | PosthogService
  | PrismaService
  | RedisClientService
  | UserModelCredentialsProvider
  | Scope.Scope;
