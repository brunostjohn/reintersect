import type {
  ConnectPeerIdentity,
  ConnectPeerState,
  OwnConnectPeer,
} from "@reintersect/connect-svelte/connectIdentity";
import type { ConnectPeerStatus } from "@reintersect/effect/schema";

const CREATED_AT = Date.UTC(2026, 8, 1);

export const STORY_DISCONNECTED_AT = Date.UTC(2026, 8, 20);

const STORY_STATUS_REASONS: Partial<Record<ConnectPeerStatus, string>> = {
  disconnected: "disconnected_by_host",
  gone: "circle_deleted",
};

const peer = (
  identity: Omit<ConnectPeerIdentity, "organizationId" | "status">,
  status: ConnectPeerStatus = "active",
): ConnectPeerState => ({
  ...identity,
  organizationId: null,
  status,
  statusReason: STORY_STATUS_REASONS[status] ?? null,
  disconnectedAt: status === "disconnected" ? STORY_DISCONNECTED_AT : null,
  updatedAt: status === "gone" ? STORY_DISCONNECTED_AT : CREATED_AT,
});

const own = (identity: ConnectPeerState, peers: ReadonlyArray<ConnectPeerState>) => ({
  ...identity,
  connection: { peers },
});

const reintersectHost = peer({
  id: "peer-reintersect-host",
  kind: "reintersect",
  role: "host",
  displayName: "Reintersect",
  avatarUrl: null,
});

const rocicorpSlack = peer({
  id: "peer-rocicorp-slack",
  kind: "slack",
  role: "peer",
  displayName: "Rocicorp",
  avatarUrl: null,
});

const hooliHost = peer({
  id: "peer-hooli-host",
  kind: "reintersect",
  role: "host",
  displayName: "Reintersect",
  avatarUrl: null,
});

const hooliDiscord = peer({
  id: "peer-hooli-discord",
  kind: "discord",
  role: "peer",
  displayName: "Hooli",
  avatarUrl: null,
});

const acmeHost = peer({
  id: "peer-acme-host",
  kind: "reintersect",
  role: "host",
  displayName: "Reintersect",
  avatarUrl: null,
});

const acmePeer = peer({
  id: "peer-acme",
  kind: "reintersect",
  role: "peer",
  displayName: "Acme",
  avatarUrl: null,
});

const northwindHost = peer({
  id: "peer-northwind-host",
  kind: "reintersect",
  role: "host",
  displayName: "Northwind",
  avatarUrl: null,
});

const northwindCopy = peer(
  {
    id: "peer-northwind-copy",
    kind: "reintersect",
    role: "peer",
    displayName: "Reintersect",
    avatarUrl: null,
  },
  "disconnected",
);

const globexHost = peer(
  {
    id: "peer-globex-host",
    kind: "reintersect",
    role: "host",
    displayName: "Globex",
    avatarUrl: null,
  },
  "gone",
);

const globexCopy = peer({
  id: "peer-globex-copy",
  kind: "reintersect",
  role: "peer",
  displayName: "Reintersect",
  avatarUrl: null,
});

const rocicorpHost = peer({
  id: "peer-rocicorp-engineering-host",
  kind: "reintersect",
  role: "host",
  displayName: "Rocicorp Engineering",
  avatarUrl: null,
});

const rocicorpCopy = peer(
  {
    id: "peer-rocicorp-engineering-copy",
    kind: "reintersect",
    role: "peer",
    displayName: "Reintersect",
    avatarUrl: null,
  },
  "disconnected",
);

export interface StoryConnectedCircle {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly visibility: "public" | "private";
  readonly connectPeer: OwnConnectPeer;
}

export const STORY_SLACK_CIRCLE: StoryConnectedCircle = {
  id: "team-rocicorp",
  slug: "rocicorp",
  name: "Vendor: Rocicorp",
  visibility: "public",
  connectPeer: own(reintersectHost, [reintersectHost, rocicorpSlack]),
};

export const STORY_DISCORD_CIRCLE: StoryConnectedCircle = {
  id: "team-hooli-discord",
  slug: "hooli-community",
  name: "Hooli community",
  visibility: "public",
  connectPeer: own(hooliHost, [hooliHost, hooliDiscord]),
};

export const STORY_REINTERSECT_CIRCLE: StoryConnectedCircle = {
  id: "team-acme",
  slug: "acme",
  name: "Acme",
  visibility: "private",
  connectPeer: own(acmeHost, [acmeHost, acmePeer]),
};

export const STORY_DISCONNECTED_CIRCLE: StoryConnectedCircle = {
  id: "team-northwind",
  slug: "northwind",
  name: "Northwind launch",
  visibility: "public",
  connectPeer: own(northwindCopy, [northwindHost, northwindCopy]),
};

export const STORY_HOST_GONE_CIRCLE: StoryConnectedCircle = {
  id: "team-globex",
  slug: "globex",
  name: "Globex partnership",
  visibility: "public",
  connectPeer: own(globexCopy, [globexHost, globexCopy]),
};

export const STORY_LONG_NAMES_CIRCLE: StoryConnectedCircle = {
  id: "team-frens",
  slug: "frens",
  name: "Frens and friends of Frens",
  visibility: "private",
  connectPeer: own(rocicorpCopy, [rocicorpHost, rocicorpCopy]),
};

export const STORY_CONNECTED_CIRCLES = [
  STORY_SLACK_CIRCLE,
  STORY_DISCORD_CIRCLE,
  STORY_REINTERSECT_CIRCLE,
  STORY_DISCONNECTED_CIRCLE,
];
