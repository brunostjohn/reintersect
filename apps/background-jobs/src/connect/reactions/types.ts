import type { ConnectOp } from "@reintersect/database/generatedClient";
import type { OriginActor } from "#connect/actors";
import { Data, type Option } from "effect";

export type ReactionItem = Data.TaggedEnum<{
  Post: { readonly postId: string };
  Reply: { readonly commentId: string };
}>;

export const ReactionItem = Data.taggedEnum<ReactionItem>();

export interface SourceReaction {
  readonly id: string;
  readonly emoji: string;
  readonly anchor: PrismaJson.ReactionAnchor | null;
  readonly createdAt: Date;
  readonly item: ReactionItem;
  readonly reactor: Option.Option<OriginActor>;
}

export type ReactionDecision = Data.TaggedEnum<{
  apply: { readonly reactor: OriginActor };
  skip: { readonly reason: string };
}>;

export const ReactionDecision = Data.taggedEnum<ReactionDecision>();

export interface ReactionDecisionOptions {
  readonly reaction: SourceReaction;
  readonly op: ConnectOp;
  readonly targetPeerId: string;
}

export interface ReactionCopy {
  readonly id: string;
  readonly item: ReactionItem;
  readonly actorId: string;
  readonly emoji: string;
  readonly anchor: PrismaJson.ReactionAnchor | null;
  readonly createdAt: Date;
}

export interface ReactionCopyIdOptions {
  readonly originKey: string;
  readonly targetPeerId: string;
}

export interface ReactionCopyIdsOptions extends ReactionCopyIdOptions {
  readonly sourcePeerId: string;
  readonly hostPeerId: string | null;
}

export interface SlackReactionKeyOptions {
  readonly sourcePeerId: string;
  readonly ts: string;
  readonly user: string;
  readonly reaction: string;
}

export interface RegisterReactionOptions {
  readonly connectionId: string;
  readonly originPeerId: string;
  readonly reactionId: string;
  readonly itemObjectId: string;
}

export interface RegisteredReactionOptions {
  readonly originPeerId: string;
  readonly reactionId: string;
}
