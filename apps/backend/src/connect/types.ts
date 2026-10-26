import type {
  ConnectBackfill,
  ConnectPeerKind,
  ConnectPeerStatus,
  SlackReplyBlock,
  TeamKind,
} from "@reintersect/effect/schema";
import type { ConnectRosterTargetKindSchema } from "./rpc";

export interface OwnPeer {
  readonly id: string;
  readonly connectionId: string;
  readonly kind: ConnectPeerKind;
  readonly role: "host" | "peer";
  readonly status: ConnectPeerStatus;
  readonly teamId: string;
}

export type ConnectActingSide = "host" | "peer";

export type ConnectRosterTargetKind = typeof ConnectRosterTargetKindSchema.Type;

export interface CircleKindChange {
  readonly teamId: string;
  readonly from: TeamKind;
  readonly to: TeamKind;
}

export interface KeyedConnection {
  readonly id: string;
  readonly secret: { readonly linkNonce: string };
}

export interface SlackReply {
  readonly text: string;
  readonly blocks: ReadonlyArray<SlackReplyBlock>;
}

export type ExternalCircleOrigin = "member" | "system";

export interface HomeCircle {
  readonly id: string;
  readonly slug: string;
  readonly backfill: ConnectBackfill;
}

export type HomeConnectionSkip =
  | "not_configured"
  | "home_missing"
  | "owner_missing"
  | "already_connected";
