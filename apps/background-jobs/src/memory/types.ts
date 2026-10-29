import type { KeyValueStore } from "@effect/platform";
import type { MemoryMessageRole, MemoryScope } from "@reintersect/agent-memory";
import type { ModelProvider } from "@reintersect/database";
import type { ModelDetails, ReasoningEffort } from "@reintersect/effect/schema";
import type {
  AiModelProvider,
  RedisClientService,
  TokenUsage,
  UserModelCredentialsProvider,
} from "@reintersect/effect/services";
import type { Context, HashMap, HashSet } from "effect";
import type { ReasoningEffort as OpenRouterReasoningEffort } from "#ai";
import type { AgentConversationUserMessageRow } from "#ai/eventsToUiMessages";
import type { RenderSystemEventOptions } from "#ai/renderSystemEvent";
import type { CallCounterparts } from "#calls/counterparts/types";
import type { MirrorCall, MirrorSegment } from "#memory/callSelect";
import type { MemoryConversationAttachment } from "#memory/sourceAttachments";

export interface MemoryConversationUserMessage
  extends Omit<AgentConversationUserMessageRow, "attachments"> {
  readonly attachments?: ReadonlyArray<MemoryConversationAttachment>;
  readonly authorId: string;
  readonly createdAt: Date;
}

export interface MemoryConversationEvent {
  readonly id: string;
  readonly sortPath: string;
  readonly userMessage: MemoryConversationUserMessage | null;
  readonly assistantMessage: {
    readonly id: string;
    readonly message: unknown;
    readonly triggeredById: string | null;
    readonly modelProvider: ModelProvider | null;
    readonly createdAt: Date;
  } | null;
  readonly systemEvent: RenderSystemEventOptions["event"] | null;
}

export type MemoryEntryPlacement = "new" | "prior";

export type MemoryEntryIdentity =
  | {
      readonly kind: "agentConversation";
      readonly conversationId: string;
      readonly messageId: string | null;
      readonly eventId: string | null;
      readonly authorMemberId: string | null;
    }
  | {
      readonly kind: "codingCommand";
      readonly conversationId: string;
      readonly codingCommandId: string;
      readonly authorMemberId: string | null;
    }
  | {
      readonly kind: "codingSession";
      readonly codingSessionId: string;
      readonly eventId: string;
      readonly authorMemberId: string | null;
    };

export interface RenderedMemoryEntry {
  readonly placement: MemoryEntryPlacement;
  readonly eventId: string;
  readonly sortPath: string;
  readonly role: MemoryMessageRole;
  readonly authorMemberId: string | null;
  readonly servingRequestOfMemberId: string | null;
  readonly observedOn: string;
  readonly context: boolean;
  readonly evidenceFor: "repository" | null;
  readonly repositoryHandle: string | null;
  readonly text: string;
  readonly identity: MemoryEntryIdentity;
}

export interface MemoryConversationOwner {
  readonly memberId: string;
  readonly orgId: string;
  readonly userId: string;
}

export type MemoryModelRoute =
  | {
      readonly kind: "openrouter";
      readonly model?: string;
      readonly reasoningEffort?: OpenRouterReasoningEffort;
    }
  | {
      readonly kind: "subscription";
      readonly userId: string;
      readonly modelProvider: ModelProvider;
      readonly model: ModelDetails;
      readonly reasoningEffort: ReasoningEffort | undefined;
      readonly services: Context.Context<MemorySubscriptionServices>;
    };

export type MemorySubscriptionServices =
  | RedisClientService
  | KeyValueStore.KeyValueStore
  | UserModelCredentialsProvider;

export type MemoryModelRouteKind = MemoryModelRoute["kind"];

export const MEMORY_SUBSCRIPTION_FALLBACK_REASONS = [
  "routing_disabled",
  "no_trigger",
  "fixture_model",
  "member_deactivated",
  "credentials_missing",
  "model_unavailable",
  "usage_limit",
  "credentials_rejected",
  "billing",
  "request_rejected",
  "overloaded",
  "rate_limited",
  "retries_exhausted",
  "invalid_output",
  "unclassified",
] as const;

export type MemorySubscriptionFallbackReason =
  (typeof MEMORY_SUBSCRIPTION_FALLBACK_REASONS)[number];

export type MemoryBilledTo = "reintersect" | "member_subscription";

export type MemoryConversationRouting = "member_subscription" | "openrouter";

export interface MemoryExtractionCounters {
  readonly added: number;
  readonly blockedByForget: number;
  readonly droppedInvalid: number;
  readonly droppedSecret: number;
  readonly skippedDuplicate: number;
  readonly superseded: number;
}

export interface MemoryExtractionOutcome {
  readonly counters: MemoryExtractionCounters;
  readonly eventsRemain: boolean;
  readonly pending?: "lock_busy" | "attachments_pending" | "cursor_conflict";
  readonly skipped?: string;
}

export interface MemoryModelCallRecord {
  readonly call: "initial" | "repair";
  readonly route: MemoryModelRouteKind;
  readonly provider: AiModelProvider;
  readonly model: string;
  readonly reasoningEffort: string | undefined;
  readonly usage: TokenUsage;
  readonly costUsd: number | null;
  readonly durationMs: number;
  readonly fallbackReason: MemorySubscriptionFallbackReason | undefined;
}

export type DocumentMemoryLocation =
  | { readonly kind: "post"; readonly postId: string; readonly teamId: string }
  | {
      readonly kind: "reply";
      readonly postId: string;
      readonly replyId: string;
      readonly teamId: string;
    }
  | {
      readonly kind: "conversation";
      readonly circleIds: ReadonlyArray<string>;
      readonly conversationId: string;
    }
  | { readonly kind: "message" };

export interface DocumentMemoryUploader {
  readonly memberId: string;
  readonly userId: string;
}

export interface MirrorOwner {
  readonly memberId: string | null;
  readonly name: string | null;
  readonly participantId: string;
}

export interface MirrorContext {
  readonly call: MirrorCall;
  readonly counterparts: CallCounterparts;
  readonly handles: ReadonlyMap<string, string>;
  readonly originMs: number;
  readonly owners: HashMap.HashMap<string, MirrorOwner>;
  readonly properNouns: HashSet.HashSet<string>;
  readonly recordedAt: Date;
  readonly scope: MemoryScope;
  readonly segments: ReadonlyArray<MirrorSegment>;
  readonly segmentsBySeq: HashMap.HashMap<number, MirrorSegment>;
  readonly speakerMembers: HashMap.HashMap<string, string>;
  readonly transcriptVersion: number;
}
