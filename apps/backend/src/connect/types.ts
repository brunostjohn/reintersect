import type {
  ConnectPeerKind,
  ConnectPeerStatus,
  SlackReplyBlock,
} from "@reintersect/effect/schema";

export interface OwnPeer {
  readonly id: string;
  readonly connectionId: string;
  readonly kind: ConnectPeerKind;
  readonly role: "host" | "peer";
  readonly status: ConnectPeerStatus;
  readonly teamId: string;
}

export type ConnectActingSide = "host" | "peer";

export interface KeyedConnection {
  readonly id: string;
  readonly secret: { readonly linkNonce: string };
}

export interface SlackReply {
  readonly text: string;
  readonly blocks: ReadonlyArray<SlackReplyBlock>;
}
