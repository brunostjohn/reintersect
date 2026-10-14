import type {
  ConnectDelivery,
  Prisma,
  TeamConnection,
  TeamConnectionPeer,
} from "@reintersect/database/generatedClient";
import type { ApplyOutcome } from "#connect/types";
import { Data, type Option } from "effect";

export interface ApplyConnection
  extends Pick<TeamConnection, "id" | "hostPeerId" | "createdByMemberId"> {
  readonly linkNonce: string;
}

export interface ApplyContext {
  readonly tx: Prisma.TransactionClient;
  readonly delivery: ConnectDelivery;
  readonly sourcePeer: TeamConnectionPeer;
  readonly targetPeer: TeamConnectionPeer;
  readonly connection: ApplyConnection;
  readonly originOrgName: string;
}

export type ApplyBase = Omit<ApplyContext, "tx">;

export interface TargetCircle {
  readonly teamId: string;
  readonly orgId: string;
}

export type MirrorFollowUp = Data.TaggedEnum<{
  PostCreated: TargetCircle & {
    readonly postId: string;
    readonly backfill: boolean;
  };
  ReplyCreated: {
    readonly postId: string;
    readonly commentId: string;
    readonly repliesToId: string | null;
    readonly actorId: string;
    readonly backfill: boolean;
  };
  PostEdited: { readonly postId: string };
  ReplyEdited: { readonly commentId: string };
  PostRetracted: {
    readonly postId: string;
    readonly commentIds: ReadonlyArray<string>;
    readonly callMirrorIds: ReadonlyArray<string>;
  };
  ReplyRetracted: { readonly commentIds: ReadonlyArray<string>; readonly postId: string | null };
  MessageCreated: TargetCircle & {
    readonly commentId: string;
    readonly postId: string | null;
    readonly entryId: string;
    readonly createdAt: Date;
    readonly actorId: string;
  };
}>;

export const MirrorFollowUp = Data.taggedEnum<MirrorFollowUp>();

export interface MirrorResult {
  readonly outcome: ApplyOutcome;
  readonly followUp: Option.Option<MirrorFollowUp>;
}
