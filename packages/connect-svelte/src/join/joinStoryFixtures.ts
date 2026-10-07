// i18n-ignore-file: storybook fixtures
import type { JoinInvite } from "./types";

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

export const STORY_NORTHWIND_INVITE: JoinInvite = {
  connectionId: "connection-northwind",
  hostOrganizationId: "org-northwind",
  hostWorkspaceName: "Northwind",
  hostWorkspaceLogoUrl: null,
  circleName: "Launch partners",
  circleEmoji: "🚀",
  invitedBy: { id: "member-mara", name: "Mara Quinn", avatarUrl: null },
  paths: ["slack", "reintersect"],
};

export const STORY_LONG_NAMES_INVITE: JoinInvite = {
  connectionId: "connection-long",
  hostOrganizationId: "org-northwind-traders",
  hostWorkspaceName: "Northwind Traders International Holdings Group",
  hostWorkspaceLogoUrl: null,
  circleName: "Launch partners and incident follow-ups",
  circleEmoji: null,
  invitedBy: {
    id: "member-maximilian",
    name: "Maximilian Alexander Featherstonehaugh-Whitmore",
    avatarUrl: null,
  },
  paths: ["slack", "reintersect"],
};

export const STORY_NO_INVITER_INVITE: JoinInvite = { ...STORY_INVITE, invitedBy: null };

export const STORY_SLACK_ONLY_INVITE: JoinInvite = { ...STORY_INVITE, paths: ["slack"] };

export const STORY_DISCORD_INVITE: JoinInvite = {
  ...STORY_NORTHWIND_INVITE,
  paths: ["slack", "discord", "reintersect"],
};

export const STORY_DISCORD_LONG_NAMES_INVITE: JoinInvite = {
  ...STORY_LONG_NAMES_INVITE,
  paths: ["slack", "discord", "reintersect"],
};

export const STORY_CHAT_ONLY_INVITE: JoinInvite = { ...STORY_INVITE, paths: ["slack", "discord"] };

export const STORY_DISCORD_ONLY_INVITE: JoinInvite = { ...STORY_INVITE, paths: ["discord"] };

export const STORY_REINTERSECT_HREF = "#connect-a-reintersect-workspace";
