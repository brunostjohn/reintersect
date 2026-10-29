import { Match, Option, Schema } from "effect";

export const MemorySourceKindSchema = Schema.Literal(
  "agentConversation",
  "codingCommand",
  "codingSession",
  "post",
  "reply",
  "decision",
  "call",
  "manual",
  "connector",
  "fileUpload",
  "directMessage",
  "app",
  "storyEdit",
);

export type MemorySourceKind = typeof MemorySourceKindSchema.Type;

export const MEMORY_SOURCE_KINDS = MemorySourceKindSchema.literals;

export const MemorySourceLinkKindSchema = Schema.Literal(
  "conversation",
  "post",
  "reply",
  "decision",
  "call",
  "command",
  "codingSession",
  "connector",
  "document",
  "directMessage",
  "app",
  "story",
);

export interface MemorySourceAgentConversation {
  readonly sourceKind: "agentConversation";
  readonly conversationId: string;
  readonly userMessageId?: string;
  readonly assistantMessageId?: string;
  readonly eventId?: string;
}

export interface MemorySourceCodingCommand {
  readonly sourceKind: "codingCommand";
  readonly conversationId: string;
  readonly codingCommandId: string;
}

export interface MemorySourceCodingSession {
  readonly sourceKind: "codingSession";
  readonly codingSessionId: string;
  readonly codingSessionEventId: string;
}

export interface MemorySourcePost {
  readonly sourceKind: "post";
  readonly postId: string;
}

export interface MemorySourceReply {
  readonly sourceKind: "reply";
  readonly postId: string | null;
  readonly replyId: string;
}

export interface MemorySourceDecision {
  readonly sourceKind: "decision";
  readonly postId: string;
  readonly decisionId: string;
}

export interface MemorySourceCallSegment {
  readonly id: string;
  readonly seq: number;
  readonly startMs: number;
}

export interface MemorySourceCall {
  readonly sourceKind: "call";
  readonly callId: string;
  readonly postId: string;
  readonly transcriptVersion: number;
  readonly segment: MemorySourceCallSegment | null;
}

export interface MemorySourceManual {
  readonly sourceKind: "manual";
  readonly conversationId?: string;
  readonly memberId: string;
  readonly nonce: string;
}

export interface MemorySourceConnector {
  readonly sourceKind: "connector";
  readonly externalRef: string;
  readonly eventId: string;
  readonly externalUrl: string;
  readonly connectorResourceId?: string;
}

export interface MemorySourceFileUpload {
  readonly sourceKind: "fileUpload";
  readonly fileUploadId: string;
  readonly revision: number;
  readonly postId?: string;
  readonly replyId?: string;
  readonly conversationId?: string;
}

export interface MemorySourceDirectMessage {
  readonly sourceKind: "directMessage";
  readonly memberChatMessageId: string;
}

export interface MemorySourceApp {
  readonly sourceKind: "app";
  readonly appInstallId: string;
  readonly nonce: string;
  readonly externalUrl?: string;
  readonly externalTitle?: string;
}

export interface MemorySourceStoryEdit {
  readonly sourceKind: "storyEdit";
  readonly storyId: string;
  readonly storySteerId: string;
  readonly factKey?: string;
  readonly passageUrl?: string;
}

export type MemorySource =
  | MemorySourceAgentConversation
  | MemorySourceCodingCommand
  | MemorySourceCodingSession
  | MemorySourcePost
  | MemorySourceReply
  | MemorySourceDecision
  | MemorySourceCall
  | MemorySourceManual
  | MemorySourceConnector
  | MemorySourceFileUpload
  | MemorySourceDirectMessage
  | MemorySourceApp
  | MemorySourceStoryEdit;

export interface MemoryProvenanceInput {
  readonly source: MemorySource;
  readonly authorMemberId: string | null;
  readonly observedAt: Date;
  readonly quote: string | null;
}

export interface MemoryProvenanceRow {
  readonly id: string;
  readonly memoryId: string;
  readonly sourceKind: MemorySourceKind;
  readonly sourceKey: string;
  readonly authorMemberId: string | null;
  readonly conversationId: string | null;
  readonly userMessageId: string | null;
  readonly assistantMessageId: string | null;
  readonly eventId: string | null;
  readonly codingCommandId: string | null;
  readonly codingSessionId: string | null;
  readonly postId: string | null;
  readonly replyId: string | null;
  readonly decisionId: string | null;
  readonly externalRef: string | null;
  readonly externalUrl: string | null;
  readonly callId: string | null;
  readonly callTranscriptVersion: number | null;
  readonly callSegmentSeq: number | null;
  readonly callSegmentStartMs: number | null;
  readonly fileUploadId: string | null;
  readonly memberChatMessageId: string | null;
  readonly quote: string | null;
  readonly observedAt: Date;
  readonly createdAt: Date;
}

const WHOLE_CONVERSATION_ANCHOR = "conversation";

const messageAnchor = (label: string, id: string | undefined) =>
  Option.map(Option.fromNullable(id), (value) => `${label}:${value}`);

const callSegmentAnchor = (segment: MemorySourceCallSegment | null) =>
  Option.match(Option.fromNullable(segment), {
    onNone: () => "",
    onSome: ({ seq }) => `:s${seq}`,
  });

const storyFactAnchor = ({ factKey }: MemorySourceStoryEdit) =>
  Option.match(Option.fromNullable(factKey), {
    onNone: () => "",
    onSome: (key) => `:${key}`,
  });

const agentConversationAnchor = (source: MemorySourceAgentConversation) =>
  messageAnchor("user", source.userMessageId).pipe(
    Option.orElse(() => messageAnchor("assistant", source.assistantMessageId)),
    Option.orElse(() => messageAnchor("event", source.eventId)),
    Option.getOrElse(() => WHOLE_CONVERSATION_ANCHOR),
  );

export const sourceKey = Match.type<MemorySource>().pipe(
  Match.discriminatorsExhaustive("sourceKind")({
    agentConversation: (source) =>
      `agentConversation:${source.conversationId}:${agentConversationAnchor(source)}`,
    codingCommand: (source) => `codingCommand:${source.codingCommandId}`,
    codingSession: (source) =>
      `codingSession:${source.codingSessionId}:${source.codingSessionEventId}`,
    post: (source) => `post:${source.postId}`,
    reply: (source) => `reply:${source.replyId}`,
    decision: (source) => `decision:${source.decisionId}`,
    call: (source) =>
      `call:${source.callId}:v${source.transcriptVersion}${callSegmentAnchor(source.segment)}`,
    manual: (source) => `manual:${source.memberId}:${source.nonce}`,
    connector: (source) => `connector:${source.externalRef}:${source.eventId}`,
    fileUpload: (source) => `fileUpload:${source.fileUploadId}:r${source.revision}`,
    directMessage: (source) => `directMessage:${source.memberChatMessageId}`,
    app: (source) => `app:${source.appInstallId}:${source.nonce}`,
    storyEdit: (source) => `storyEdit:${source.storySteerId}${storyFactAnchor(source)}`,
  }),
);
