import type { OwnConnectPeer } from "@reintersect/connect-svelte/connectIdentity";
import { connectIdentity } from "@reintersect/connect-svelte/connectIdentity";
import { CONNECT_RECEIVING_PEER_STATUSES } from "@reintersect/effect/schema/connect";
import { Array, Option, pipe } from "effect";

export interface MirrorConnection {
  readonly readOnly: boolean;
  readonly peers: ReadonlyArray<{ readonly id: string; readonly status: string }>;
}

export interface MirrorDetachedOptions {
  readonly originPeerId: string;
  readonly connection: MirrorConnection | undefined;
}

export const mirrorDetached = ({ originPeerId, connection }: MirrorDetachedOptions) =>
  connection === undefined ||
  connection.readOnly ||
  !connection.peers.some(
    ({ id, status }) =>
      id === originPeerId && Array.contains(CONNECT_RECEIVING_PEER_STATUSES, status),
  );

interface MirrorCircle {
  readonly id: string;
  readonly connectPeer?: OwnConnectPeer | null | undefined;
}

export const withoutDetachedMirrors = <TMirror extends { teamId: string; originPeerId: string }>(
  mirrors: readonly TMirror[],
  circles: readonly MirrorCircle[],
) =>
  Array.filter(
    mirrors,
    ({ teamId, originPeerId }) =>
      !mirrorDetached({
        originPeerId,
        connection: pipe(
          Array.findFirst(circles, ({ id }) => id === teamId),
          Option.flatMapNullable(({ connectPeer }) => connectPeer),
          Option.map(connectIdentity),
          Option.getOrUndefined,
        ),
      }),
  );

export const hostsMirrors = (identity: ReturnType<typeof connectIdentity> | undefined) =>
  identity?.peers.some(({ id, kind }) => kind === "reintersect" && id !== identity.ownPeerId) ===
  true;
