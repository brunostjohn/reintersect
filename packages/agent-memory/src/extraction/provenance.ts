import type { MemorySource as MemoryProvenanceSource } from "#schema/provenance";
import type { MemoryMessageIdentity } from "#source/types";
import type { MemoryMessageRole } from "./literalSchemas";
import { Match } from "effect";

export interface ProvenanceSourceOptions {
  readonly identity: MemoryMessageIdentity;
  readonly role: MemoryMessageRole;
}

export const provenanceSourceFor = ({
  identity,
  role,
}: ProvenanceSourceOptions): MemoryProvenanceSource =>
  Match.value(identity).pipe(
    Match.discriminatorsExhaustive("kind")({
      agentConversation: (entry) => ({
        sourceKind: "agentConversation" as const,
        conversationId: entry.conversationId,
        userMessageId: role === "agent" ? undefined : (entry.messageId ?? undefined),
        assistantMessageId: role === "agent" ? (entry.messageId ?? undefined) : undefined,
        eventId: entry.eventId ?? undefined,
      }),
      codingCommand: (entry) => ({
        sourceKind: "codingCommand" as const,
        conversationId: entry.conversationId,
        codingCommandId: entry.codingCommandId,
      }),
      codingSession: (entry) => ({
        sourceKind: "codingSession" as const,
        codingSessionId: entry.codingSessionId,
        codingSessionEventId: entry.eventId,
      }),
      post: (entry) => ({ sourceKind: "post" as const, postId: entry.postId }),
      reply: (entry) => ({
        sourceKind: "reply" as const,
        postId: entry.postId,
        replyId: entry.replyId,
      }),
      call: (entry) => ({
        sourceKind: "call" as const,
        callId: entry.callId,
        postId: entry.postId,
        transcriptVersion: entry.transcriptVersion,
        segment: entry.segment,
      }),
      connector: (entry) => ({
        sourceKind: "connector" as const,
        externalRef: entry.externalRef,
        eventId: entry.eventId,
        externalUrl: entry.externalUrl,
        connectorResourceId: entry.connectorResourceId,
      }),
      directMessage: (entry) => ({
        sourceKind: "directMessage" as const,
        memberChatMessageId: entry.memberChatMessageId,
      }),
    }),
  );
