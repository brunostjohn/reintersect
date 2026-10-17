import type {
  ChatAuthor,
  CircleStatusState,
  CitedMessage,
  ConversationKind,
  ConversationPhase,
  LinkedRecord,
  StatusChip,
  TextSource,
} from "./types";

export type LoopStripKind = "waitingOnYou" | "agreed" | "new" | "done";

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
