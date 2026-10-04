import type {
  ConnectPeerKind,
  ConnectPeerStatus,
  SlackReplyBlock,
} from "@reintersect/effect/schema";
import type { Option } from "effect";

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

export interface SlackChannelInstallation {
  readonly id: string;
  readonly installedBySlackUserId: string;
  readonly tokenEnvelope: Option.Option<string>;
}

export type SlackChannelPeerState = "live" | "ended";

export interface SlackChannelConnection {
  readonly peerId: string;
  readonly connectionId: string;
  readonly state: SlackChannelPeerState;
  readonly status: ConnectPeerStatus;
  readonly statusReason: Option.Option<string>;
  readonly pausedUntil: Option.Option<Date>;
  readonly joinedAt: Date;
  readonly endedAt: Date;
  readonly installation: SlackChannelInstallation;
  readonly workspaceName: string;
  readonly circleName: string;
  readonly hostOrganizationId: Option.Option<string>;
  readonly hostTeamId: Option.Option<string>;
  readonly createdByMemberId: Option.Option<string>;
  readonly otherWorkspaces: number;
  readonly readOnlyUrl: Option.Option<string>;
}

export interface SlackReply {
  readonly text: string;
  readonly blocks: ReadonlyArray<SlackReplyBlock>;
}
