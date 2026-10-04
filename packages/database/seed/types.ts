import type { ConnectBurstStatePayload } from "@reintersect/database/browser";
import type {
  ConnectBackfill,
  ConnectDeliveryState,
  ConnectObjectKind,
  ConnectOp,
  ConnectPeerStatus,
  Prisma,
  TeamConnectionStatus,
  TeamRole,
  TeamVisibility,
} from "@reintersect/database/generatedClient";

export interface SeedOffset {
  readonly days?: number;
  readonly hours?: number;
  readonly minutes?: number;
  readonly seconds?: number;
}

export interface ConnectSeedContext {
  readonly tx: Prisma.TransactionClient;
  readonly now: Date;
  readonly sandboxBrunoMemberId: string;
  readonly sandboxFabiaMemberId: string;
}

export interface SeedCircleMember {
  readonly memberId: string;
  readonly role: TeamRole;
}

export interface SeedCircle {
  readonly id: string;
  readonly orgId: string;
  readonly name: string;
  readonly slug: string;
  readonly emoji: string;
  readonly visibility: TeamVisibility;
  readonly createdAt: Date;
  readonly members: ReadonlyArray<SeedCircleMember>;
}

export interface SeedInvite {
  readonly token: string;
  readonly createdAt: Date;
  readonly expiresAt: Date;
  readonly consumedAt?: Date;
  readonly consumedByPeerId?: string;
}

export interface SeedConnection {
  readonly id: string;
  readonly status: TeamConnectionStatus;
  readonly createdAt: Date;
  readonly hostPeerId: string;
  readonly linkNonce: string;
  readonly revokedAt?: Date;
  readonly peers: ReadonlyArray<Prisma.TeamConnectionPeerCreateManyConnectionInput>;
  readonly invites: ReadonlyArray<SeedInvite>;
}

export interface SeedSlackInstallation {
  readonly id: string;
  readonly slackTeamId: string;
  readonly slackTeamName: string;
  readonly slackTeamDomain: string;
  readonly installedBySlackUserId: string;
  readonly createdAt: Date;
  readonly revokedAt?: Date;
  readonly lastEventAt: Date;
}

export interface SeedPost {
  readonly id: string;
  readonly authorId: string;
  readonly title: string;
  readonly body: string | ReadonlyArray<string>;
  readonly createdAt: Date;
}

export interface SeedReply {
  readonly id: string;
  readonly postId: string;
  readonly authorId: string;
  readonly text: string | ReadonlyArray<string>;
  readonly createdAt: Date;
  readonly repliesToId?: string;
  readonly internal?: boolean;
  readonly editedAt?: Date;
}

export interface SeedDecision {
  readonly id: string;
  readonly postId: string;
  readonly resolvedByMemberId: string;
  readonly ownerMemberIds: ReadonlyArray<string>;
  readonly titleText: string;
  readonly summaryText: string;
  readonly createdAt: Date;
}

export interface CircleTimeline {
  readonly teamId: string;
  readonly posts: ReadonlyArray<SeedPost>;
  readonly replies?: ReadonlyArray<SeedReply>;
  readonly decisions?: ReadonlyArray<SeedDecision>;
}

export interface SeedReplica {
  readonly peerId: string;
  readonly postId?: string | null;
  readonly commentId?: string | null;
  readonly slackTs?: string;
  readonly slackAnchorTs?: string;
  readonly burstState?: ConnectBurstStatePayload;
  readonly updatedAt?: Date;
}

export interface SeedObject {
  readonly id: string;
  readonly kind: ConnectObjectKind;
  readonly originPeerId: string;
  readonly originRowId: string;
  readonly rootObjectId?: string;
  readonly parentObjectId?: string;
  readonly createdAt: Date;
  readonly replicas: ReadonlyArray<SeedReplica>;
}

export interface SeedDelivery {
  readonly sourcePeerId: string;
  readonly targetPeerId: string;
  readonly objectKind: ConnectObjectKind;
  readonly op: ConnectOp;
  readonly sourceRowId: string;
  readonly sourceRootId: string;
  readonly createdAt: Date;
  readonly state?: ConnectDeliveryState;
  readonly externalEventId?: string;
  readonly lastErrorCode?: string;
  readonly attempts?: number;
  readonly finishedAt?: Date;
}

export interface SlackPeers {
  readonly hostPeerId: string;
  readonly slackPeerId: string;
}

export interface SlackMirror {
  readonly peers: SlackPeers;
  readonly key: string;
  readonly kind: "post" | "reply";
  readonly slackOrigin?: boolean;
  readonly hostRowId: string;
  readonly ts?: string;
  readonly anchorTs?: string;
  readonly createdAt: Date;
  readonly rootKey?: string;
  readonly parentKey?: string;
  readonly burstState?: ConnectBurstStatePayload;
}

export type SlackDelivery = Omit<SeedDelivery, "sourcePeerId" | "targetPeerId">;

export interface HostPeerOptions {
  readonly id: string;
  readonly teamId: string;
  readonly joinedAt: Date;
  readonly backfill?: ConnectBackfill;
}

export interface ConnectRows {
  readonly connectionId: string;
  readonly objects: ReadonlyArray<SeedObject>;
  readonly deliveries: ReadonlyArray<SeedDelivery>;
}

export type PairSide = "host" | "peer";

export type PairCarry = "insert" | "backfill" | "cancelled" | "local";

export interface PairAuthor {
  readonly side: PairSide;
  readonly key: string;
  readonly actorId: string;
  readonly name: string;
}

export interface PairReply {
  readonly key: string;
  readonly author: PairAuthor;
  readonly text: string | ReadonlyArray<string>;
  readonly at: Date;
  readonly repliesTo?: string;
  readonly internal?: boolean;
  readonly carry?: PairCarry;
}

export interface PairConversation {
  readonly key: string;
  readonly author: PairAuthor;
  readonly title: string;
  readonly body: ReadonlyArray<string>;
  readonly at: Date;
  readonly carry?: PairCarry;
  readonly replies?: ReadonlyArray<PairReply>;
}

export interface PairParty {
  readonly peerId: string;
  readonly teamId: string | null;
  readonly workspaceName: string;
}

export interface PairContent {
  readonly key: string;
  readonly joinedAt: Date;
  readonly cancelledAt?: Date;
  readonly host: PairParty;
  readonly peer: PairParty;
  readonly conversations: ReadonlyArray<PairConversation>;
}

export interface PeerLifecycle {
  readonly status: ConnectPeerStatus;
  readonly statusReason?: string;
  readonly pausedUntil?: Date;
  readonly disconnectedAt?: Date;
  readonly updatedAt?: Date;
}

export interface ConnectStateLink {
  readonly connectionId: string;
  readonly linkNonce: string;
  readonly invites: ReadonlyArray<SeedInvite>;
}

export interface ConnectStateSummary {
  readonly title: string;
  readonly name: string;
  readonly slug: string;
  readonly sandboxSlug?: string;
  readonly connection?: ConnectStateLink;
}
