import type { ChatImportRow } from "$lib/components/chatImport/types";
import { storyImportRow } from "$lib/components/chatImport/story/slackStoryFixtures";

export const STORY_DISCORD_SERVER_ICON =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 36 36'><rect width='36' height='36' rx='8' fill='%230f766e'/><text x='18' y='24' font-family='sans-serif' font-size='16' font-weight='700' text-anchor='middle' fill='white'>F</text></svg>";

export const storyDiscordImportRow = (overrides: Partial<ChatImportRow> = {}) =>
  storyImportRow({
    provider: "discord",
    sourceWorkspaceId: "1150000000000000001",
    sourceWorkspaceName: "Fable Labs",
    sourceWorkspaceDomain: null,
    sourceEmailDomain: null,
    sourceWorkspaceIconUrl: STORY_DISCORD_SERVER_ICON,
    includeBookmarks: false,
    includePins: false,
    customEmojiCount: 24,
    huddleTranscriptCount: 0,
    groupDmCount: 0,
    ...overrides,
  });

export const storyDiscordArchiveRow = (overrides: Partial<ChatImportRow> = {}) =>
  storyDiscordImportRow({
    source: "export",
    connectedAt: null,
    customEmojiCount: 0,
    ...overrides,
  });
