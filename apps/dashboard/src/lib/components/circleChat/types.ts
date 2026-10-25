import type { CallRingOutcome, MemberChatMessageKind } from "@reintersect/database/zero";
import type {
  CircleStatusIcon,
  CircleStatusState,
  ConversationChangeSource,
  ConversationPhase,
  ConversationStatusCause,
  PostReplyHintCitation,
  ProactiveCase,
  ProactiveFeedback,
} from "@reintersect/effect/schema";
import type { VoiceMemoAttrs } from "@reintersect/tiptap/isomorphic";
import type { DmCallPhase } from "@reintersect/zero/mutations";
import type { JSONContent } from "@tiptap/core";
import type { MessageAttachmentView } from "$lib/components/agents/model";
import type { AppInvokedBy } from "$lib/components/circleChat/apps/invocations/types";
import type { VoiceMemoSource, VoiceTopicLinkView } from "$lib/components/circleChat/tray/types";
import type { HostedIntegrationBlocks } from "$lib/components/editor/adapters/integrationBlockRows";
import type { PersonWaitView } from "$lib/components/persons/types";
import type { ReactionGroup } from "$lib/components/reactions/reactionActors";
import type { ActorIdentity } from "$lib/identity/actorIdentity";

export interface ChatPrimaryAction {
  readonly kind: "edit" | "reply";
  readonly onSelect: () => void;
}

export type {
  CircleStatusState,
  ConversationPhase,
  MessageFiling,
  ProactiveCase,
  ProactiveFeedback,
} from "@reintersect/effect/schema";

export type ConversationKind =
  | "message"
  | "call"
  | "agentRun"
  | "pullRequest"
  | "decision"
  | "writeUp"
  | "video"
  | "screenshots";

export type LoopStripKind = "waitingOnYou" | "agreed" | "new" | "done";

export type TextSource = ConversationChangeSource;

export interface ChatAuthor {
  readonly actorId: string;
  readonly name: string;
  readonly shortName: string;
  readonly identity: ActorIdentity;
  readonly isViewer: boolean;
  readonly personId?: string;
  readonly probable?: boolean;
}

export interface CitedMessage {
  readonly messageId: string;
  readonly author: ChatAuthor;
  readonly snippet: string;
  readonly at: number;
}

export type StatusSetter =
  | { readonly kind: "machine"; readonly cause: ConversationStatusCause | null }
  | { readonly kind: "person"; readonly author: ChatAuthor | null };

export interface LineVisibility {
  readonly lineShown: boolean;
  readonly engaged: boolean;
}

export interface StatusChip {
  readonly phase: ConversationPhase;
  readonly engaged: boolean;
  readonly circleStatusId: string | null;
  readonly label: string | null;
  readonly icon: CircleStatusIcon | null;
  readonly waitingOn: ReadonlyArray<ChatAuthor>;
  readonly waitingOnRoom: boolean;
  readonly setBy: StatusSetter;
  readonly why: CitedMessage | null;
  readonly changedAt: number;
}

export interface ConversationLabel {
  readonly conversationId: string;
  readonly title: string;
  readonly titleSource: TextSource;
  readonly status: StatusChip;
  readonly href: string;
}

export type FilingState =
  | { readonly kind: "pending" }
  | { readonly kind: "smallTalk" }
  | { readonly kind: "unfiled" }
  | { readonly kind: "filed"; readonly conversationId: string; readonly provisional: boolean }
  | { readonly kind: "explicit"; readonly conversationId: string }
  | { readonly kind: "corrected"; readonly conversationId: string }
  | { readonly kind: "direct" };

export type InlineReplyTarget =
  | {
      readonly kind: "message";
      readonly messageId: string;
      readonly streamEntryId: string | null;
      readonly author: ChatAuthor;
      readonly snippet: string;
      readonly attachmentCount: number;
    }
  | { readonly kind: "unavailable"; readonly messageId: string };

export type AttachmentTrayItem =
  | { readonly kind: "media"; readonly view: MessageAttachmentView }
  | { readonly kind: "file"; readonly view: MessageAttachmentView }
  | { readonly kind: "doc"; readonly view: MessageAttachmentView; readonly excerpt: string | null }
  | {
      readonly kind: "voice";
      readonly attrs: VoiceMemoAttrs;
      readonly memo?: VoiceMemoSource | null;
    };

export type RunCardState = "queued" | "running" | "needsInput" | "succeeded" | "failed" | "stopped";

export interface RunCard {
  readonly runId: string;
  readonly conversationId: string | null;
  readonly title: string;
  readonly state: RunCardState;
  readonly startedBy: ChatAuthor;
  readonly startedAt: number;
  readonly finishedAt: number | null;
  readonly latestStep: string | null;
  readonly pullRequest: PullRequestLink | null;
  readonly href: string;
}

export interface PullRequestLink {
  readonly number: number;
  readonly title: string;
  readonly url: string;
}

export interface ProactiveMessage {
  readonly id: string;
  readonly case: ProactiveCase;
  readonly citationMessageIds: ReadonlyArray<string>;
  readonly decision: LinkedRecord | null;
  readonly related: RelatedConversation | null;
  readonly dismissed: boolean;
  readonly feedback: ProactiveFeedback | null;
}

export interface ChatReplyHint {
  readonly id: string;
  readonly answer: string;
  readonly citations: ReadonlyArray<PostReplyHintCitation>;
  readonly messages: ReadonlyMap<string, CitedMessage | null>;
}

export interface LinkedRecord {
  readonly id: string;
  readonly kind: ConversationKind;
  readonly title: string;
  readonly href: string | null;
}

export interface RelatedConversation {
  readonly postId: string;
  readonly title: string;
  readonly circleName: string | null;
  readonly circleEmoji: string | null;
  readonly href: string | null;
}

export type CallCardStatus = "scheduled" | "live" | "ended" | "cancelled";

export interface CallTopicLink {
  readonly index: number;
  readonly title: string;
  readonly conversation: ConversationLabel | null;
}

export interface CallCard {
  readonly callId: string;
  readonly postId: string;
  readonly title: string | null;
  readonly status: CallCardStatus;
  readonly scheduledFor: number | null;
  readonly startedAt: number | null;
  readonly durationSeconds: number | null;
  readonly nobodyJoined: boolean;
  readonly startedBy: ChatAuthor;
  readonly participantCount: number;
  readonly inRoom: boolean;
  readonly unnamedVoices: number;
  readonly headline: string | null;
  readonly topics: ReadonlyArray<CallTopicLink>;
}

export interface ChatMessageRow {
  readonly kind: "message";
  readonly entryId: string;
  readonly messageId: string;
  readonly createdAt: number;
  readonly saidAt?: number | null;
  readonly updatedAt: number;
  readonly editedAt: number | null;
  readonly author: ChatAuthor;
  readonly content: JSONContent | null;
  readonly sourceContent: JSONContent;
  readonly plainText: string;
  readonly isGif: boolean;
  readonly replyTo: InlineReplyTarget | null;
  readonly attachments: ReadonlyArray<AttachmentTrayItem>;
  readonly reactions: ReadonlyArray<ReactionGroup>;
  readonly filing: FilingState;
  readonly conversation: ConversationLabel | null;
  readonly proactive: ProactiveMessage | null;
  readonly hint: ChatReplyHint | null;
  readonly run: RunCard | null;
  readonly invocation?: AppInvokedBy | null;
  readonly integrationBlocks?: HostedIntegrationBlocks;
  readonly memoTopics?: ReadonlyArray<VoiceTopicLinkView> | undefined;
}

export interface ChatAnchorRow {
  readonly kind: "anchor";
  readonly entryId: string;
  readonly createdAt: number;
  readonly author: ChatAuthor;
  readonly conversation: ConversationLabel;
  readonly opening: JSONContent | null;
  readonly openingText: string;
  readonly replyCount: number;
  readonly repliers: ReadonlyArray<ChatAuthor>;
  readonly lastReplyAt: number | null;
  readonly reactions: ReadonlyArray<ReactionGroup>;
}

export type ChatMenuRow = ChatMessageRow | ChatAnchorRow;

export interface ChatCallRow {
  readonly kind: "call";
  readonly entryId: string;
  readonly createdAt: number;
  readonly call: CallCard;
  readonly conversation: ConversationLabel | null;
}

export interface ChatCallState {
  readonly status: CallCardStatus;
  readonly ringOutcome: CallRingOutcome | null;
  readonly startedAt: number | null;
  readonly durationSeconds: number | null;
  readonly headline: string | null;
}

export type ChatSystemEvent =
  | {
      readonly kind: "call";
      readonly callId: string;
      readonly phase: DmCallPhase;
      readonly partnerMemberId: string;
      readonly call: ChatCallState | null;
    }
  | {
      readonly kind: "moveRequest";
      readonly moveRequestId: string;
      readonly teamId: string;
      readonly messageCount: number;
      readonly counterpart: ChatAuthor;
    }
  | {
      readonly kind: "moveLink";
      readonly moveRequestId: string;
      readonly teamId: string;
      readonly postId: string;
      readonly messageCount: number;
    }
  | { readonly kind: "unsupported"; readonly messageKind: MemberChatMessageKind };

export interface ChatSystemRow {
  readonly kind: "system";
  readonly entryId: string;
  readonly messageId: string;
  readonly createdAt: number;
  readonly author: ChatAuthor;
  readonly event: ChatSystemEvent;
  readonly conversation: null;
}

export type ChatRow = ChatMessageRow | ChatAnchorRow | ChatCallRow | ChatSystemRow;

export interface ConversationCard {
  readonly postId: string;
  readonly kind: ConversationKind;
  readonly title: string;
  readonly titleSource: TextSource;
  readonly whereStands: string | null;
  readonly whereStandsWhy: CitedMessage | null;
  readonly linePending: boolean;
  readonly status: StatusChip;
  readonly startedBy: ChatAuthor;
  readonly participants: ReadonlyArray<ChatAuthor>;
  readonly externalWaits: ReadonlyArray<PersonWaitView>;
  readonly linked: ReadonlyArray<LinkedRecord>;
  readonly messageCount: number;
  readonly lastMessageAt: number;
  readonly unread: boolean;
  readonly href: string;
}

export interface StatusHistoryItem {
  readonly id: string;
  readonly previousPhase: ConversationPhase | null;
  readonly status: StatusChip;
}

export interface LoopStripCounts {
  readonly since: number;
  readonly counts: Readonly<Record<LoopStripKind, number>>;
  readonly conversationIds: Readonly<Record<LoopStripKind, ReadonlyArray<string>>>;
}

export interface AgreedNudge {
  readonly postId: string;
  readonly title: string;
  readonly statement: string | null;
  readonly why: CitedMessage;
  readonly anchorMessageId: string;
  readonly agreedAt: number;
}

export interface CircleStatusOption {
  readonly id: string | null;
  readonly phase: ConversationPhase;
  readonly label: string | null;
  readonly state: CircleStatusState;
  readonly position: number;
  readonly examplePostIds: ReadonlyArray<string>;
}
