import type { Row } from "@reintersect/database/zero";
import type {
  ConversationCorrectionKind,
  ConversationPhase,
  MessageFiling,
  ProactiveCase,
  ProactiveFeedback,
} from "@reintersect/effect/schema";
import type { builder } from "#builder";

export type CircleMessageRow = Row<typeof builder.teamMessageBoardPostComment>;

export type PlacementFiling = Extract<MessageFiling, "machine" | "corrected">;

export type PlacementSource = "structurer" | "thread" | "pane" | "person" | "agent" | "call";

export type PlacementLogOutcome = "applied" | "skipped_explicit" | "skipped_person" | "stale";

export type SkipReason = "explicit" | "corrected";

export interface PlacementLogContext {
  readonly source: PlacementSource;
  readonly requestKey: string;
  readonly actorId: string | null;
  readonly correctionId: string | null;
}

export interface PlacementLogEntry extends PlacementLogContext {
  readonly teamId: string;
  readonly messageId: string;
  readonly chosen: string | null;
  readonly filing: MessageFiling;
  readonly outcome: PlacementLogOutcome;
}

export interface CorrectionLogEntry {
  readonly id: string;
  readonly teamId: string;
  readonly kind: ConversationCorrectionKind;
  readonly actorId: string;
  readonly messageIds: ReadonlyArray<string>;
  readonly fromPostId: string | null;
  readonly toPostId: string | null;
  readonly fromPhase: ConversationPhase | null;
  readonly toPhase: ConversationPhase | null;
  readonly fromStatusId: string | null;
  readonly toStatusId: string | null;
  readonly fromTitle: string | null;
  readonly toTitle: string | null;
  readonly agreedStatement: string | null;
  readonly fromStatusLabel: string | null;
  readonly cardRevision: number | null;
}

export interface ReactionRemovalLogEntry {
  readonly teamId: string;
  readonly commentId: string;
  readonly reactionId: string;
  readonly emoji: string;
  readonly anchor: unknown;
  readonly reactorMemberId: string | null;
  readonly reactorActorId: string | null;
  readonly removedByMemberId: string;
  readonly reactedAt: number;
}

export interface ProactiveFeedbackLogEntry {
  readonly teamId: string;
  readonly proactiveId: string;
  readonly messageId: string;
  readonly kind: ProactiveCase;
  readonly postId: string | null;
  readonly memberId: string;
  readonly feedback: ProactiveFeedback | null;
  readonly dismissed: boolean;
}

export type StructuringTombstoneKind = "message" | "conversation";

export interface TombstoneLogEntry {
  readonly teamId: string;
  readonly kind: StructuringTombstoneKind;
  readonly entityIds: ReadonlyArray<string>;
}

export interface SkippedPlacement {
  readonly messageId: string;
  readonly reason: SkipReason;
}

export interface ThreadGroup {
  readonly root: CircleMessageRow;
  readonly children: ReadonlyArray<CircleMessageRow>;
  readonly detach: boolean;
}

export interface MessageRefiling {
  readonly messageId: string;
  readonly fromPostId: string | null;
  readonly toPostId: string | null;
}

export interface PlacementResult {
  readonly movedIds: ReadonlyArray<string>;
  readonly fromPostIds: ReadonlyArray<string>;
  readonly toPostId: string | null;
  readonly skipped: ReadonlyArray<SkippedPlacement>;
  readonly refiled: ReadonlyArray<MessageRefiling>;
}

export type TopicSource =
  | { readonly kind: "call"; readonly callId: string }
  | { readonly kind: "memo"; readonly memoId: string };
