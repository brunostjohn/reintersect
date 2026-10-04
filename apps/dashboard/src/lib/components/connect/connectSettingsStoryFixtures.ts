// i18n-ignore-file: storybook fixtures

import type { ConnectPeerStatus } from "@reintersect/effect/schema";
import type { ConnectSettingsOwnPeer, ConnectSettingsPeer } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;

const JOINED_AT = Date.UTC(2026, 8, 1);

const CONNECTION_ID = "connection-story";

export const STORY_TEAM_ID = "team-story";

export const STORY_CIRCLE = {
  id: STORY_TEAM_ID,
  emoji: "🤝",
  name: "Vendor: Rocicorp",
  slug: "rocicorp",
  teamMembers: [],
  visibility: "public",
};

export const STORY_INVITE_URL = "https://shared.reintersect.com/connect/join/cj2k9x7qv4m8s1p6";

export const STORY_READ_ONLY_URL =
  "https://shared.reintersect.com/connect/connection-story/k7m2q9x4v8s1p6c3n5b0";

interface StoryPeerOptions {
  readonly id: string;
  readonly kind: ConnectSettingsPeer["kind"];
  readonly role: ConnectSettingsPeer["role"];
  readonly displayName: string;
  readonly status?: ConnectPeerStatus;
  readonly lastActivityDaysAgo?: number;
}

const storyPeer = ({
  status = "active",
  lastActivityDaysAgo = 0,
  ...identity
}: StoryPeerOptions): ConnectSettingsPeer => ({
  ...identity,
  status,
  connectionId: CONNECTION_ID,
  avatarUrl: null,
  organizationId: null,
  joinedAt: identity.role === "host" ? null : JOINED_AT,
  createdAt: JOINED_AT,
  updatedAt: Date.now() - lastActivityDaysAgo * DAY_MS - 2 * 60 * 60 * 1000,
});

const HOST = storyPeer({
  id: "peer-story-host",
  kind: "reintersect",
  role: "host",
  displayName: "Reintersect",
});

export const STORY_SLACK_PEER = storyPeer({
  id: "peer-story-slack",
  kind: "slack",
  role: "peer",
  displayName: "Rocicorp",
});

export const STORY_REINTERSECT_PEER = storyPeer({
  id: "peer-story-acme",
  kind: "reintersect",
  role: "peer",
  displayName: "Acme",
  status: "paused",
  lastActivityDaysAgo: 3,
});

export const STORY_DISCONNECTED_PEER = storyPeer({
  id: "peer-story-northwind",
  kind: "reintersect",
  role: "peer",
  displayName: "Northwind",
  status: "disconnected",
  lastActivityDaysAgo: 12,
});

const ownPeer = (
  own: ConnectSettingsPeer,
  peers: ReadonlyArray<ConnectSettingsPeer>,
): ConnectSettingsOwnPeer => ({ ...own, disconnectedAt: null, connection: { peers } });

export const STORY_HOST_POPULATED = ownPeer(HOST, [
  HOST,
  STORY_SLACK_PEER,
  STORY_REINTERSECT_PEER,
  STORY_DISCONNECTED_PEER,
]);

export const STORY_HOST_REINTERSECT_ONLY = ownPeer(HOST, [
  HOST,
  STORY_REINTERSECT_PEER,
  STORY_DISCONNECTED_PEER,
]);

export const STORY_HOST_WAITING = ownPeer({ ...HOST, status: "invited" }, [
  { ...HOST, status: "invited" },
]);

const PEER_SIDE_OWN = storyPeer({
  id: "peer-story-own-copy",
  kind: "reintersect",
  role: "peer",
  displayName: "Reintersect",
});

const PEER_SIDE_HOST = storyPeer({
  id: "peer-story-remote-host",
  kind: "reintersect",
  role: "host",
  displayName: "Northwind",
});

export const STORY_PEER_SIDE = ownPeer(PEER_SIDE_OWN, [PEER_SIDE_HOST, PEER_SIDE_OWN]);
