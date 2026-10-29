import type { ProviderOptions } from "@ai-sdk/provider-utils";
import type { ModelProvider } from "@reintersect/database";
import type {
  AgentConversationPurpose,
  ModelDetails,
  ReasoningEffort,
} from "@reintersect/effect/schema";
import type { AiPromptRef } from "@reintersect/effect/services";
import type { Instructions, LanguageModel, ModelMessage } from "ai";
import type { Effect, Option, Ref, Runtime } from "effect";
import type { makeAgentToolsets } from "#ai/agentToolsets";
import type { loadAgentTurnContext, TurnUser } from "#ai/agentTurnContext";
import type { CompactionRunState, LiveCompactionRequest } from "#ai/compaction/index";
import type { ExecuteSignals } from "#ai/executeDeclaration";
import type { MessageStreamMetadata } from "#ai/streamTiming";
import type { CodingConversationContextValue } from "#ai/tools/coding/context";
import type { AgentMemoryToolContextValue } from "#ai/tools/conversationContext";
import type { TranscriptWriter } from "#ai/transcript/index";
import type { AgentUIMessage } from "#exports/ai/index";
import type { LayersProvidedByMainLive } from "#layers";
import type { MemoryScheduling } from "#memory/scheduling";
import type { AgentReferenceScheduler } from "#services/agentReferenceScheduling";
import type { CallDoItScheduling } from "#services/callDoItScheduling";
import type { PageRender } from "#services/pageRender";
import type { SearchSyncScheduler } from "#services/searchSync";
import { Data } from "effect";

export interface StoryContextLine {
  readonly storyId: string;
  readonly url: string;
  readonly text: string;
}

export type StoryContextSource = Data.TaggedEnum<{
  Conversation: { readonly conversationId: string };
  DirectMessages: { readonly memberIds: readonly [string, string] };
  SharedConversations: { readonly conversationIds: readonly [string, string] };
}>;

export const StoryContextSource = Data.taggedEnum<StoryContextSource>();

export interface MemberNameCandidate {
  readonly memberId: string;
  readonly displayName: string;
}

export type AgentSessionStartReason = "workspace" | "sign-in" | "disabled" | "closed";

export type AgentInternalFailureReason =
  | "interrupted"
  | "time-cap"
  | "nothing-to-send"
  | "wrong-agent";

export type AgentTurnServices =
  | AgentReferenceScheduler
  | CallDoItScheduling
  | LayersProvidedByMainLive
  | MemoryScheduling
  | PageRender
  | SearchSyncScheduler;

export type AgentTurnContext = Effect.Effect.Success<ReturnType<typeof loadAgentTurnContext>>;

export type AgentToolsets = Effect.Effect.Success<ReturnType<typeof makeAgentToolsets>>;

export interface AgentModelRequest {
  readonly adapter: (modelId: string) => LanguageModel;
  readonly instructions: Instructions | undefined;
  readonly reasoning: Exclude<ReasoningEffort, "max"> | undefined;
  readonly providerOptions: ProviderOptions;
  readonly toolsets: AgentToolsets;
  readonly liveCompaction: LiveCompactionRequest;
}

export interface AgentTurnRefs {
  readonly commitInitiator: Ref.Ref<string | undefined>;
  readonly currentReplyMessageId: Ref.Ref<string>;
  readonly segmentStepOffset: Ref.Ref<number>;
  readonly executeSignals: ExecuteSignals;
  readonly lastPreparedMessages: Ref.Ref<readonly ModelMessage[]>;
  readonly declarationContext: Ref.Ref<readonly ModelMessage[]>;
  readonly compactionState: Ref.Ref<CompactionRunState>;
  readonly memoryState: Ref.Ref<Option.Option<string>>;
  readonly meta: Ref.Ref<MessageStreamMetadata>;
  readonly transcript: TranscriptWriter;
}

export interface AgentTurn {
  readonly user: TurnUser;
  readonly chatId: string;
  readonly streamId: string;
  readonly purpose: AgentConversationPurpose;
  readonly modelProvider: ModelProvider;
  readonly modelId: string;
  readonly modelDetails: ModelDetails;
  readonly reasoningEffort?: ReasoningEffort;
  readonly contextWindow?: number;
  readonly promptRef: AiPromptRef;
  readonly attributeSenders: boolean;
  readonly codingEnabled: boolean;
  readonly uiMessages: AgentUIMessage[];
  readonly modelMessages: ModelMessage[];
  readonly replyMessageId: string;
  readonly seedMessage: AgentUIMessage | undefined;
  readonly context: AgentTurnContext;
  readonly memoryToolContext: AgentMemoryToolContextValue;
  readonly codingConversationContext: CodingConversationContextValue;
  readonly request: AgentModelRequest;
  readonly refs: AgentTurnRefs;
  readonly runtime: Runtime.Runtime<AgentTurnServices>;
  readonly turnRuntime: Runtime.Runtime<AgentTurnServices>;
}
