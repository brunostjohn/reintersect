import type {
  ConnectPeerIdentity,
  connectIdentity,
} from "@reintersect/connect-svelte/connectIdentity";
import { CONNECT_ENDED_PEER_STATUSES } from "@reintersect/effect/schema/connect";
import { Array } from "effect";

type ConnectionIdentity = ReturnType<typeof connectIdentity>;

export type CircleDetachment = "ended" | "not_connected";

export type CircleConnectionMark =
  | { readonly state: "connected"; readonly kind: ConnectPeerIdentity["kind"] }
  | { readonly state: "paused" | "disconnected" | "external" | CircleDetachment };

export type ConnectedHeaderStatus = "connected" | "paused" | "disconnected";

interface CircleConnectionMarkOptions {
  readonly connection: ConnectionIdentity | undefined;
  readonly detached?: CircleDetachment;
  readonly external?: boolean;
}

export const circleConnectionMark = ({
  connection,
  detached,
  external = false,
}: CircleConnectionMarkOptions): CircleConnectionMark | undefined => {
  if (connection?.readOnly) return { state: "disconnected" };
  if (connection?.paused) return { state: "paused" };
  if (connection?.counterpart) return { state: "connected", kind: connection.counterpart.kind };
  if (detached !== undefined) return { state: detached };
  if (external) return { state: "external" };

  return undefined;
};

interface DetachedPeer {
  readonly status: string;
  readonly connection?:
    | { readonly peers: ReadonlyArray<{ role: string; joinedAt: number | null }> }
    | undefined;
}

interface CircleDetachmentOptions {
  readonly hasCounterpart: boolean;
  readonly own: DetachedPeer | undefined;
  readonly notFound: boolean;
}

export const circleDetachment = ({
  hasCounterpart,
  own,
  notFound,
}: CircleDetachmentOptions): CircleDetachment | undefined => {
  if (hasCounterpart) return undefined;
  if (own === undefined) return notFound ? "not_connected" : undefined;

  const ended =
    Array.contains(CONNECT_ENDED_PEER_STATUSES, own.status) ||
    Array.some(
      own.connection?.peers ?? [],
      ({ role, joinedAt }) => role === "peer" && joinedAt !== null,
    );

  return ended ? "ended" : "not_connected";
};

export const connectedHeaderStatus = (
  connection: ConnectionIdentity | undefined,
): ConnectedHeaderStatus => {
  if (connection?.readOnly) return "disconnected";
  if (connection?.paused || connection?.counterpart?.status === "paused") return "paused";

  return "connected";
};

interface CircleHeaderTitleOptions {
  readonly name: string;
  readonly external: boolean;
  readonly connection: ConnectionIdentity | undefined;
  readonly settled: boolean;
}

export const circleHeaderTitle = ({
  name,
  external,
  connection,
  settled,
}: CircleHeaderTitleOptions) => {
  const counterpart = connection?.counterpart;

  return {
    notConnected: external && settled && counterpart === undefined,
    subtitle: counterpart && counterpart.displayName !== name ? name : undefined,
    title: counterpart?.displayName ?? name,
  };
};
