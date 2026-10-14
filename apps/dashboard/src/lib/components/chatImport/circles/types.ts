import type { Option } from "effect";
import type {
  ChatImportChannelRow,
  ChatImportGroupRow,
  CirclesConfirmation,
} from "$lib/components/chatImport/types";
import type { SKIP_REASON_ORDER } from "./circleDraftGroup";

export type CircleSkipReason = NonNullable<ChatImportChannelRow["skipReason"]>;

export type ShownSkipReason = (typeof SKIP_REASON_ORDER)[number];

export type CircleDraftChannel = Pick<
  ChatImportChannelRow,
  | "id"
  | "sourceChannelId"
  | "sourceParentId"
  | "kind"
  | "name"
  | "categoryName"
  | "postCount"
  | "topic"
  | "purpose"
  | "memberSourceIds"
  | "groupId"
  | "skipReason"
  | "isPrivate"
  | "isGeneral"
  | "decision"
  | "proposedReason"
  | "needsReview"
  | "membersUnknown"
  | "sampledMessageCount"
  | "botMessageCount"
  | "humanAuthorCount"
  | "botNames"
  | "activityCoveredSince"
  | "newestMessageAt"
  | "recentMessageCount"
  | "activeDaysInWindow"
  | "activityProbedAt"
  | "sharedWithTeamIds"
> &
  Partial<Pick<ChatImportChannelRow, "proposedKind" | "kindSource">>;

export type CircleTeamSource = Pick<
  NonNullable<ChatImportGroupRow["team"]>,
  "id" | "name" | "emoji" | "visibility" | "kind"
>;

export type CircleDraftGroupSource = Pick<
  ChatImportGroupRow,
  "id" | "name" | "emoji" | "isGeneral" | "proposedReason" | "teamId" | "createVisibility"
> &
  Partial<Pick<ChatImportGroupRow, "kind" | "matchSource">> & {
    readonly matchFacts?: unknown;
    readonly team?: CircleTeamSource | undefined;
  };

export type CircleOrigin = "proposal" | "user";

export type CircleVisibility = "public" | "private";

export type CircleKind = "chat" | "posts";

export type CircleMatchSource = NonNullable<ChatImportGroupRow["matchSource"]>;

export type PassedOverReason = "postsOnly" | "wouldWiden";

export interface PassedOverCircle {
  readonly name: string;
  readonly reason: PassedOverReason;
}

export interface ExistingCircle {
  readonly id: string;
  readonly name: string;
  readonly emoji: string;
  readonly visibility: CircleVisibility;
  readonly kind: CircleKind;
  readonly joined: boolean;
}

export interface NewCircleShape {
  readonly name: string;
  readonly emoji: string;
  readonly visibility: CircleVisibility;
  readonly kind: CircleKind | null;
}

export interface CircleProposalNotes {
  readonly kind: CircleKind | null;
  readonly matchTeamId: string | null;
  readonly matchSource: CircleMatchSource | null;
  readonly passedOver: PassedOverCircle | null;
}

export interface CirclesDraftSource {
  readonly groups: readonly CircleDraftGroupSource[];
  readonly channels: readonly CircleDraftChannel[];
  readonly windowDays: number;
  readonly chat?: boolean;
}

export interface NewCircleOptions {
  readonly name: string;
  readonly emoji: string;
  readonly visibility: CircleVisibility;
}

export interface CircleDraftGroup {
  readonly key: string;
  readonly name: string;
  readonly emoji: string;
  readonly included: boolean;
  readonly isGeneral: boolean;
  readonly reason: string | null;
  readonly existingTeamId: string | null;
  readonly origin: CircleOrigin;
  readonly visibility: CircleVisibility;
  readonly widened: ReadonlySet<string>;
  readonly kind: CircleKind | null;
  readonly asNew: NewCircleShape | null;
  readonly notes: CircleProposalNotes | null;
}

export interface ThreadCircle {
  readonly key: string;
  readonly name: string;
  readonly emoji: string;
}

export interface DraftThread {
  readonly channel: CircleDraftChannel;
  readonly parent: Option.Option<string>;
  readonly circle: Option.Option<ThreadCircle>;
}

export type CirclePlacement =
  | { readonly kind: "circle"; readonly key: string }
  | { readonly kind: "fold"; readonly key: string }
  | { readonly kind: "skipped"; readonly reason: ShownSkipReason };

export interface DraftState {
  readonly circles: ReadonlyMap<string, CircleDraftGroup>;
  readonly placements: ReadonlyMap<string, CirclePlacement>;
  readonly threadCircles: ReadonlyMap<string, ThreadCircle>;
}

export interface ReviewMarks {
  readonly accepted: ReadonlySet<string>;
  readonly dismissed: ReadonlySet<string>;
}

export interface DraftUndoStep {
  readonly state: DraftState;
  readonly marks: Option.Option<ReviewMarks>;
}

export interface DraftCircle extends CircleDraftGroup {
  readonly channels: readonly CircleDraftChannel[];
  readonly folds: readonly CircleDraftChannel[];
  readonly people: number;
  readonly privateSources: readonly CircleDraftChannel[];
  readonly unwidened: readonly CircleDraftChannel[];
}

export interface DraftFoldGroup {
  readonly circle: DraftCircle;
  readonly channels: readonly CircleDraftChannel[];
}

export interface SkippedChannelGroup {
  readonly reason: ShownSkipReason;
  readonly channels: readonly CircleDraftChannel[];
}

export interface DraftSummary {
  readonly channels: number;
  readonly circles: number;
  readonly conversations: number;
  readonly staying: number;
  readonly stayingByReason: Readonly<Record<ShownSkipReason, number>>;
}

export interface CircleLimitExcess {
  readonly circles: number;
  readonly folds: number;
}

export interface WorthALook {
  readonly top: readonly CircleDraftChannel[];
  readonly all: readonly CircleDraftChannel[];
  readonly total: number;
}

export interface DraftSuggestions {
  readonly inactive: readonly CircleDraftChannel[];
  readonly feeds: readonly CircleDraftChannel[];
  readonly people: readonly CircleDraftChannel[];
}

export interface DraftSearchResult {
  readonly channel: CircleDraftChannel;
  readonly placement: CirclePlacement;
}

export interface CircleStats {
  readonly memberCounts: ReadonlyMap<string, number>;
  readonly prefixCounts: ReadonlyMap<string, number>;
}

export type PlacedEvidence =
  | {
      readonly kind: "sharedPeople";
      readonly shared: number;
      readonly total: number;
      readonly circleKey: string;
    }
  | { readonly kind: "namePrefix"; readonly prefix: string }
  | { readonly kind: "ownCircle" }
  | { readonly kind: "everyoneChannel" }
  | { readonly kind: "none" };

export type SkippedEvidence =
  | { readonly kind: "apps"; readonly names: readonly string[] }
  | { readonly kind: "people" }
  | { readonly kind: "lastMessage"; readonly at: number }
  | { readonly kind: "noMessagesSince"; readonly since: number }
  | { readonly kind: "archived" }
  | { readonly kind: "empty" }
  | { readonly kind: "user" };

export type ChannelEvidence = PlacedEvidence | SkippedEvidence;

export type DropTarget =
  | { readonly kind: "circle"; readonly key: string }
  | { readonly kind: "conversations" }
  | { readonly kind: "staying" };

export interface ConfirmedCircle {
  readonly circle: CircleDraftGroup;
  readonly channelIds: readonly string[];
  readonly foldIds: readonly string[];
  readonly privateIds: readonly string[];
}

export type ConfirmedGroup = CirclesConfirmation["groups"][number];
