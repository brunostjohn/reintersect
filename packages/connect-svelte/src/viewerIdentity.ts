import type { ConnectPeerState, connectIdentity } from "./connectIdentity";
import type { ViewCircle } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Match, Option } from "effect";
import { chatPeerProvider } from "./connectIdentity";

export const isArchived = (circle: ViewCircle) =>
  circle.status === "disconnected" || circle.status === "revoked";

export const viewerChatProvider = (circle: ViewCircle) =>
  Option.getOrNull(chatPeerProvider(circle.peers));

export const viewerIndexTitle = ({ circleName }: ViewCircle) =>
  m.connect_viewer_index_title({ circle: circleName });

const hostStatus = (circle: ViewCircle) =>
  Match.value(circle.status).pipe(
    Match.when("paused", () => "paused"),
    Match.when("active", () => "active"),
    Match.orElse(() => "disconnected"),
  );

const endedAtMs = (circle: ViewCircle) =>
  circle.endedAt === null ? null : new Date(circle.endedAt).getTime();

export const viewerConnection = (circle: ViewCircle) => {
  const host: ConnectPeerState = {
    id: circle.connectionId,
    kind: "reintersect",
    role: "host",
    status: hostStatus(circle),
    displayName: circle.hostWorkspaceName,
    avatarUrl: circle.hostWorkspaceLogoUrl,
    organizationId: circle.hostOrganizationId,
    statusReason: null,
    disconnectedAt: endedAtMs(circle),
    updatedAt: 0,
  };
  const peers = Array.map(
    circle.peers,
    (peer): ConnectPeerState => ({
      id: peer.id,
      kind: peer.kind,
      role: "peer",
      status: peer.status,
      displayName: peer.name,
      avatarUrl: peer.avatarUrl,
      organizationId: peer.organizationId,
      statusReason: null,
      disconnectedAt: null,
      updatedAt: 0,
    }),
  );
  const readOnly = isArchived(circle);

  return {
    counterpart: host,
    live: !readOnly,
    ownPeerId: "",
    paused: circle.status === "paused",
    peers: [host, ...peers],
    readOnly,
    readOnlySince: endedAtMs(circle) ?? 0,
  } satisfies ReturnType<typeof connectIdentity>;
};
