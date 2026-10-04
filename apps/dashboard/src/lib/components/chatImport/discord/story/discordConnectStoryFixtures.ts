import type {
  DiscordConnectView,
  DiscordServerMark,
} from "$lib/components/chatImport/discord/types";
import type { ChatImportExportPartRow, ChatImportRow } from "$lib/components/chatImport/types";
import {
  storyExportPart,
  storyImportRow,
} from "$lib/components/chatImport/story/slackStoryFixtures";
import { LUMEN_SERVER_ICON } from "$lib/story/fakeBackend/discordFixtures";
import { STORY_ORG_ID } from "$lib/story/fakeBackend/slackRows";

export const STORY_DISCORD_IMPORT_ID = "import-discord-story";

export const STORY_SERVER: DiscordServerMark = {
  organizationId: STORY_ORG_ID,
  name: "Lumen Labs",
  iconUrl: LUMEN_SERVER_ICON,
};

export const workingView = (
  overrides: Partial<Extract<DiscordConnectView, { kind: "working" }>> = {},
): DiscordConnectView => ({
  kind: "working",
  server: STORY_SERVER,
  channelCount: 0,
  forumCount: 0,
  personCount: 0,
  proposalStatus: "idle",
  ...overrides,
});

export const storyDiscordExportPart = (
  id: string,
  status: ChatImportExportPartRow["status"],
  overrides: Partial<ChatImportExportPartRow> = {},
): ChatImportExportPartRow => ({
  ...storyExportPart(id, status),
  importId: STORY_DISCORD_IMPORT_ID,
  fileName: `Lumen Labs DiscordChatExporter ${id}.zip`,
  sourceWorkspaceId: "1100000000000000001",
  ...overrides,
});

export const storyDiscordImportRow = (overrides: Partial<ChatImportRow> = {}): ChatImportRow =>
  storyImportRow({
    id: STORY_DISCORD_IMPORT_ID,
    organizationId: STORY_ORG_ID,
    activeOrganizationId: STORY_ORG_ID,
    provider: "discord",
    source: "oauth",
    wizardStep: "connect",
    sourceWorkspaceId: "1100000000000000001",
    sourceWorkspaceName: "Lumen Labs",
    sourceWorkspaceDomain: null,
    sourceEmailDomain: null,
    sourceWorkspaceIconUrl: LUMEN_SERVER_ICON,
    connectedAt: null,
    circlesConfirmedAt: null,
    peopleConfirmedAt: null,
    snapshotStatus: "idle",
    proposalStatus: "idle",
    circlesStatus: "idle",
    probeStatus: "idle",
    channelCount: 0,
    personCount: 0,
    invitedCount: 0,
    customEmojiCount: 0,
    groups: [],
    channels: [],
    exportParts: [],
    ...overrides,
  });
