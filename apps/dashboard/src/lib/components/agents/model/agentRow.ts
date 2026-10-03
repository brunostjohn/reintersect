import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type {
  TranscriptChainSummary,
  TranscriptPart,
  TranscriptSegmentRowKind,
  TranscriptSummary,
} from "@reintersect/database/agentTranscript";
import type { JSONContent } from "@tiptap/core";
import type { CompactionRow } from "./compactionRow";
import type {
  ConversationEventRow,
  ConversationMessageMeta,
  MessageAttachment,
  MessageFeedback,
  MessageReaction,
} from "./eventsToChatMessages";
import type { ExecuteKickoffRow } from "./executeKickoffRow";
import {
  TRANSCRIPT_FOOTER_ANCHOR,
  transcriptSegmentKey,
} from "@reintersect/database/agentTranscript";
import { Array, Option, Order, Schema } from "effect";
import { toCompactionRow } from "./compactionRow";
import { toMessageAuthor } from "./eventsToChatMessages";
import { toExecuteKickoffRow } from "./executeKickoffRow";

interface AgentSegmentFields {
  id: string;
  conversationId: string;
  assistantMessageId: string;
  anchor: number;
  kind: TranscriptSegmentRowKind;
  complete: boolean;
  firstStepIndex: number;
  lastStepIndex: number;
  assistantMessage?: AssistantMessageRow | null;
}

export interface AgentSegmentRecord extends AgentSegmentFields {
  part: unknown;
  summary: unknown;
}

export interface AgentSegmentRow extends AgentSegmentFields {
  part: TranscriptPart | null;
  summary: TranscriptChainSummary | null;
}

export interface AssistantMessageRow {
  id: string;
  message: unknown;
  createdAt: number;
  persistedSteps?: number;
  completedAt?: number | null;
  transcriptSummary?: unknown;
  feedback?: readonly MessageFeedback[];
  reactions?: readonly MessageReaction[];
  attachments?: readonly MessageAttachment[];
}

export interface AgentEventRow extends ConversationEventRow {
  parentId?: string | null;
  assistantSegmentId?: string | null;
  assistantSegment?: AgentSegmentRecord | null;
  assistantMessage?: AssistantMessageRow | null;
  key?: string;
  live?: true;
  localMessage?: AgentUIMessage;
}

export interface AgentSegmentEventRow extends AgentEventRow {
  assistantSegment: AgentSegmentRow;
}

export interface AgentStartRow {
  id: string;
  sortPath: string;
}

export interface AgentRow {
  messageId: string;
  message: AgentUIMessage;
  meta?: ConversationMessageMeta;
}

export type AgentRowShape =
  | { kind: "user"; row: AgentRow }
  | { kind: "turnHead"; messageId: string }
  | { kind: "segment"; row: AgentSegmentEventRow }
  | { kind: "compaction"; compaction: CompactionRow }
  | { kind: "execute"; kickoff: ExecuteKickoffRow }
  | { kind: "none" };

const decodeTextPart = Schema.decodeUnknownOption(
  Schema.Struct({ type: Schema.Literal("text"), text: Schema.String }),
);

export const isSegmentEventRow = (event: AgentEventRow): event is AgentSegmentEventRow =>
  event.assistantSegment != null;

export const agentEventKey = (event: AgentEventRow) =>
  isSegmentEventRow(event)
    ? transcriptSegmentKey(event.assistantSegment.assistantMessageId, event.assistantSegment.anchor)
    : (event.localMessage?.id ?? event.userMessage?.id ?? event.assistantMessage?.id ?? event.id);

export const agentEventStartRow = (event: AgentEventRow): AgentStartRow => ({
  id: event.id,
  sortPath: event.sortPath,
});

export const compareAgentRows = Order.combine(
  Order.mapInput(Order.string, (event: AgentEventRow) => event.sortPath),
  Order.mapInput(Order.string, (event: AgentEventRow) => event.id),
);

export const agentTurnEndKey = (event: AgentEventRow) =>
  event.assistantMessage != null && event.parentId == null
    ? transcriptSegmentKey(event.assistantMessage.id, TRANSCRIPT_FOOTER_ANCHOR)
    : undefined;

export const assistantTranscriptSummary = (message: AssistantMessageRow | null | undefined) =>
  (message?.transcriptSummary ?? undefined) as TranscriptSummary | undefined;

export const segmentText = (segment: Pick<AgentSegmentRecord, "part">) =>
  Option.match(decodeTextPart(segment.part), { onNone: () => "", onSome: ({ text }) => text });

export const joinTurnText = (segments: readonly Pick<AgentSegmentRecord, "part">[]) =>
  segments
    .map((segment) => segmentText(segment).trim())
    .filter((text) => text.length > 0)
    .join("\n\n");

const bySegmentAnchor = Order.mapInput(
  Order.number,
  (event: AgentSegmentEventRow) => event.assistantSegment.anchor,
);

export const loadedTurnText = (rows: readonly AgentEventRow[], messageId: string) => {
  const segments = Array.filter(
    rows,
    (event): event is AgentSegmentEventRow =>
      isSegmentEventRow(event) && event.assistantSegment.assistantMessageId === messageId,
  );
  const headLoaded = rows.some(
    (event) =>
      !isSegmentEventRow(event) &&
      event.parentId == null &&
      event.assistantMessage?.id === messageId,
  );
  const footerLoaded = segments.some(({ assistantSegment }) => assistantSegment.kind === "footer");

  if (!(headLoaded && footerLoaded)) return Option.none();

  const texts = Array.filter(segments, ({ assistantSegment }) => assistantSegment.kind === "text");

  return Option.some(
    joinTurnText(Array.map(Array.sort(texts, bySegmentAnchor), (event) => event.assistantSegment)),
  );
};

const toUserRow = (event: AgentEventRow): AgentRow | null => {
  if (event.localMessage) return { messageId: event.localMessage.id, message: event.localMessage };

  if (event.userMessage) {
    return {
      messageId: event.userMessage.id,
      message: {
        id: event.userMessage.id,
        role: "user",
        parts: [{ type: "data-userContent", data: event.userMessage.content as JSONContent }],
      },
      meta: {
        createdAt: event.userMessage.createdAt,
        eventId: event.id,
        sortPath: event.sortPath,
        author: toMessageAuthor(event.userMessage),
        reactions: event.userMessage.reactions,
        attachments: event.userMessage.attachments,
      },
    };
  }

  return null;
};

export const classifyAgentRow = (event: AgentEventRow): AgentRowShape => {
  if (isSegmentEventRow(event)) return { kind: "segment", row: event };
  if (event.assistantMessage && event.parentId == null) {
    return { kind: "turnHead", messageId: event.assistantMessage.id };
  }

  const compaction = toCompactionRow(event);

  if (compaction !== null) return { kind: "compaction", compaction };

  const kickoff = toExecuteKickoffRow(event);

  if (kickoff !== null) return { kind: "execute", kickoff };

  const row = toUserRow(event);

  return row === null ? { kind: "none" } : { kind: "user", row };
};
