import type { Option } from "effect";
import type { NormalizedProposal, ProposalChannel } from "#proposal/types";
import type { ChatImportChannelKind, ChatImportProviderLabel } from "#types";

export type GroupingSkipReason = "archived" | "empty" | "botFeed" | "inactive";

export interface GroupingPerson {
  readonly sourceUserId: string;
  readonly isBot: boolean;
  readonly isDeleted: boolean;
}

export interface GroupingChannel extends ProposalChannel {
  readonly recentMessageCount: number | null;
  readonly sampledMessageCount: number | null;
  readonly botMessageCount: number | null;
  readonly humanAuthorCount: number | null;
  readonly botNames: ReadonlyArray<string>;
  readonly activityCoveredSinceMs: number | null;
  readonly membersUnknown: boolean;
  readonly kind: ChatImportChannelKind;
  readonly categoryName: string | null;
}

export interface GroupingInput {
  readonly providerLabel: ChatImportProviderLabel;
  readonly channels: ReadonlyArray<GroupingChannel>;
  readonly people: ReadonlyArray<GroupingPerson>;
  readonly nowMs: number;
  readonly windowDays: number;
}

export type ChannelRole = "general" | "graph" | "fold" | "skip";

export type ActivitySignal = "active" | "inactive" | "unknown";

export interface ChannelFeatures {
  readonly index: number;
  readonly channel: GroupingChannel;
  readonly prefix: Option.Option<string>;
  readonly tokens: ReadonlyArray<string>;
  readonly humanMembers: ReadonlyArray<string>;
  readonly role: ChannelRole;
  readonly skipReason: Option.Option<GroupingSkipReason>;
  readonly ephemeralToken: Option.Option<string>;
  readonly live: boolean;
  readonly activitySignal: ActivitySignal;
}

export interface FeatureSet {
  readonly providerLabel: ChatImportProviderLabel;
  readonly features: ReadonlyArray<ChannelFeatures>;
  readonly general: Option.Option<number>;
  readonly humanPeopleCount: number;
}

export interface Neighbor {
  readonly index: number;
  readonly weight: number;
}

export type NeighborLists = ReadonlyArray<ReadonlyArray<Neighbor>>;

export interface GraphEdge {
  readonly source: number;
  readonly target: number;
  readonly weight: number;
}

export interface SimilarityGraph {
  readonly nodes: ReadonlyArray<number>;
  readonly edges: ReadonlyArray<GraphEdge>;
}

export interface Community {
  readonly id: number;
  readonly members: ReadonlyArray<number>;
}

export interface Partition {
  readonly communities: ReadonlyArray<Community>;
  readonly resolution: number;
  readonly stability: number;
}

export type CircleKind = "team" | "topic" | "project" | "location" | "social";

export interface NamingChannel {
  readonly name: string;
  readonly topic: string;
  readonly purpose: string;
  readonly memberCount: number | null;
}

export interface NamingCommunity {
  readonly communityId: number;
  readonly size: number;
  readonly channels: ReadonlyArray<NamingChannel>;
  readonly neighborChannelNames: ReadonlyArray<string>;
  readonly category?: string;
}

export interface NamedCircle {
  readonly communityId: number;
  readonly name: string;
  readonly emoji: string;
  readonly description: string;
  readonly kind: CircleKind;
  readonly coherent: boolean;
}

export interface CircleMerge {
  readonly keep: number;
  readonly absorb: number;
}

export interface CircleRename {
  readonly communityId: number;
  readonly name: string;
}

export interface CircleReview {
  readonly merges: ReadonlyArray<CircleMerge>;
  readonly renames: ReadonlyArray<CircleRename>;
}

export interface DraftCircle {
  readonly key: string;
  readonly name: string;
  readonly emoji: string;
  readonly description: string;
  readonly kind: CircleKind;
  readonly communityIds: ReadonlyArray<number>;
}

export type PlacementOutcome = "accept" | "escalate";

export interface Placement {
  readonly index: number;
  readonly circleKey: Option.Option<string>;
  readonly top1: number;
  readonly top2: number;
  readonly outcome: PlacementOutcome;
}

export type ChannelKind = "team" | "project" | "feed" | "social";

export interface EscalationCandidate {
  readonly index: number;
  readonly sourceChannelId: string;
  readonly name: string;
  readonly topic: string;
  readonly purpose: string;
  readonly memberCount: number | null;
  readonly candidateCircleKeys: ReadonlyArray<string>;
}

export interface EscalationAnswer {
  readonly sourceChannelId: string;
  readonly circleKey: Option.Option<string>;
  readonly circleConfidence: number;
  readonly kind: ChannelKind;
  readonly kindConfidence: number;
  readonly important: number;
}

export interface GroupingThresholds {
  readonly accept: number;
  readonly margin: number;
  readonly escalationConfidence: number;
}

export interface GroupingCaps {
  readonly maxGroups: number;
  readonly maxFolds: number;
}

export interface GroupingStats {
  readonly circles: number;
  readonly escalated: number;
  readonly inactive: number;
  readonly botFeeds: number;
  readonly flagged: number;
  readonly mergedForCap: number;
  readonly folded: number;
  readonly skipped: number;
  readonly probeQueued: number;
}

export interface GroupingResult extends NormalizedProposal {
  readonly probeChannelIds: ReadonlyArray<string>;
  readonly reviewChannelIds: ReadonlyArray<string>;
  readonly stats: GroupingStats;
}
