// i18n-ignore-file: storybook fixtures
import type { JoinInvite } from "@reintersect/connect-svelte/join";
import type {
  ChosenChannel,
  ReintersectViewer,
  SlackInstallation,
  SlackInstallChannel,
} from "./types";
import { m } from "@reintersect/copy/messages";

export const STORY_INVITE: JoinInvite = {
  connectionId: "connection-story",
  hostOrganizationId: "org-reintersect",
  hostWorkspaceName: "Reintersect",
  hostWorkspaceLogoUrl: null,
  circleName: "Rocicorp",
  circleEmoji: "🧭",
  invitedBy: { id: "member-bruno", name: "Bruno St John", avatarUrl: null },
  paths: ["slack", "reintersect"],
};

export const STORY_INSTALLATION: SlackInstallation = {
  slackTeamName: "Rocicorp",
  slackTeamIconUrl: null,
};

export const STORY_CHANNELS: ReadonlyArray<SlackInstallChannel> = [
  { id: "C01GENERAL", name: "general", isPrivate: false, isMember: false, memberCount: 42 },
  { id: "C02SHARED", name: "reintersect-shared", isPrivate: false, isMember: true, memberCount: 6 },
  { id: "G03VENDOR", name: "vendor-ops", isPrivate: true, isMember: true, memberCount: 4 },
  { id: "C04RANDOM", name: "random", isPrivate: false, isMember: false, memberCount: 39 },
  { id: "C05ENG", name: "eng-sync-and-incident-follow-ups", isPrivate: false, isMember: false },
  { id: "C06RELEASE", name: "releases", isPrivate: false, isMember: false, memberCount: 1 },
];

export const STORY_CHOSEN: ChosenChannel = {
  channelName: "reintersect-shared",
  readOnlyUrl:
    "https://shared.reintersect.com/connect/0c5d4a3e-9b1f-4f63-8f0c-4a6f1d2b7e11/kQ2m7v0xR8yJ3pZ1aN5cW9sT4dL6hF",
};

export const STORY_CONTEXT = m.connect_join_picker_context({
  theirWorkspace: STORY_INSTALLATION.slackTeamName,
  circle: STORY_INVITE.circleName,
  workspace: STORY_INVITE.hostWorkspaceName,
});

export const STORY_VIEWER: ReintersectViewer = { workspaceName: "Rocicorp" };

export const STORY_INVITE_LANDING_URL =
  "https://shared.reintersect.com/connect/join/cj2k9x7qv4m8s1p6";
