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
  HarnessSandboxSession,
  PosthogService,
  RedisClientService,
  UserModelCredentialsProvider,
  VercelSandboxError,
} from "@reintersect/effect/services";
import type { ToolSet, UIMessageStreamWriter } from "ai";
import type { Effect, HashSet, Option, Ref, Scope } from "effect";
import type { TurnUser } from "#ai/agentTurnContext";
import type {
  CodingEnvironmentUnavailableError,
  CodingPublishFailedError,
} from "#ai/tools/coding/errors";
import type { AgentErrorData, AgentUIMessage } from "#exports/ai/index";
import type { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import type { CodingWorkspace } from "#services/codingWorkspace";
import type { GithubCoding } from "#services/githubCoding";
import type { HarnessBackupScheduling } from "#services/harnessBackupScheduling";
import type { HarnessSessionBackup } from "#services/harnessSessionBackup";
import type { HarnessSessions } from "#services/harnessSessions";
import type { HarnessLimitScope } from "./harnessAccountSignalReading";
import type { keepCredentialFresh } from "./harnessCredentials";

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
  readonly attributionMemberId?: Ref.Ref<string | undefined>;
}

export type HarnessCredentialHandle = Effect.Effect.Success<
  ReturnType<typeof keepCredentialFresh<HarnessCredentialBrokerError>>
>;

export interface HarnessTurn {
  readonly agent: HarnessAgent<HarnessV1, ToolSet>;
  readonly session: HarnessAgentSession;
  readonly secrets: ReadonlyArray<string>;
  readonly row: MemberAgentConversationHarnessSession;
  readonly provider: ModelProvider;
  readonly accountRowId: Option.Option<string>;
  readonly harnessSandbox: HarnessSandboxSession;
  readonly credential?: HarnessCredentialHandle;
}

export type HarnessAccountSwitchReason = "limit" | "warning" | "revoked";

export type HarnessModelAccount = Effect.Effect.Success<
  ReturnType<(typeof UserModelCredentialsProvider.Service)["listAccounts"]>
>[number];

export interface HarnessAccountSwapTurn {
  readonly kind: HarnessKind;
  readonly user: TurnUser;
  readonly conversationId: string;
  readonly streamId: string;
  readonly modelId: string;
  readonly provider: ModelProvider;
  readonly credential: HarnessCredentialHandle;
  readonly harnessSandbox: HarnessSandboxSession;
  readonly writer: UIMessageStreamWriter<AgentUIMessage>;
  readonly replyMessageId: Ref.Ref<string>;
  readonly priorFailure: Option.Option<AgentErrorData>;
}

export interface HarnessSwitchNote {
  readonly id: string;
  readonly data: AgentErrorData;
}

export interface HarnessSettlingAccount {
  readonly until: number;
  readonly resets: HashSet.HashSet<number>;
}

export interface HarnessAccountSwapState {
  readonly tried: Ref.Ref<HashSet.HashSet<string>>;
  readonly switches: Ref.Ref<number>;
  readonly earlyChecked: Ref.Ref<HashSet.HashSet<string>>;
  readonly limitActed: Ref.Ref<HashSet.HashSet<string>>;
  readonly limitSwitchNote: Ref.Ref<Option.Option<HarnessSwitchNote>>;
  readonly limitedWithoutSwitch: Ref.Ref<Option.Option<HarnessLimitScope>>;
  readonly accountResets: Ref.Ref<HashSet.HashSet<number>>;
  readonly settling: Ref.Ref<Option.Option<HarnessSettlingAccount>>;
  readonly failureMarked: Ref.Ref<boolean>;
  readonly resumeCard: Ref.Ref<Option.Option<AgentErrorData>>;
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
  | CodingPublishFailedError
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
