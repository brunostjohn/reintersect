import type {
  ChatImportExportPartRow,
  ChatImportHistoryRow,
  ChatImportLatestRow,
  ChatImportRow,
} from "$lib/components/chatImport/types";
import { Array, Option, Struct } from "effect";
import { storyPerson } from "$lib/components/chatImport/people/peopleStoryFixtures";
import {
  storyExportPart,
  storyImportRow,
} from "$lib/components/chatImport/story/slackStoryFixtures";

type StoryTeam = NonNullable<ChatImportLatestRow["groups"][number]["team"]>;

const DAY_MS = 86_400_000;

export const STORY_STARTED_AT = Date.UTC(2026, 8, 12);

const storyTeam = (groupId: string, name: string): StoryTeam => ({
  id: `team-${groupId}`,
  name,
  emoji: "💬",
  slug: name.toLowerCase(),
  description: null,
  image: null,
  imageTransformedAt: null,
  createdAt: STORY_STARTED_AT - 30 * DAY_MS,
  visibility: "public",
  joinPolicy: "open",
  external: false,
  agentLevel: null,
  legacyPostCount: 0,
  legacyEventCount: 0,
  orgId: "organization-story",
  legacyLatestActivityId: null,
  kind: "chat",
  legacyLatestStreamEntryId: null,
});

export const storyLatestRow = (overrides: Partial<ChatImportRow> = {}): ChatImportLatestRow => {
  const row = storyImportRow({ createdAt: STORY_STARTED_AT, ...overrides });

  return {
    ...row,
    groups: Array.map(row.groups, (group) => ({
      ...group,
      team: group.teamId ? storyTeam(group.id, group.name) : undefined,
    })),
  };
};

export const storyHistoryRow = (row: ChatImportLatestRow): ChatImportHistoryRow => ({
  ...Struct.omit(row, "channels"),
  groups: Array.filterMap(row.groups, (group) =>
    group.confirmed && group.teamId !== null
      ? Option.some(Struct.omit(group, "channels"))
      : Option.none(),
  ),
});

interface StoryStoredPartOptions {
  readonly id: string;
  readonly status: ChatImportExportPartRow["status"];
  readonly importId?: string;
}

export const storyStoredPart = ({
  id,
  status,
  importId = "import-story",
}: StoryStoredPartOptions): ChatImportExportPartRow => ({
  ...storyExportPart(id, status),
  importId,
  uploadedAt: STORY_STARTED_AT,
});

export const storyDeletedPart = (id: string): ChatImportExportPartRow => ({
  ...storyStoredPart({ id, status: "imported" }),
  objectDeletedAt: STORY_STARTED_AT + DAY_MS,
});

export const storyPastRow = (
  id: string,
  overrides: Partial<ChatImportRow> = {},
): ChatImportHistoryRow =>
  storyHistoryRow(
    storyLatestRow({
      id,
      createdAt: STORY_STARTED_AT - 30 * DAY_MS,
      activeOrganizationId: null,
      ...overrides,
    }),
  );

export const STORY_JOIN_TOKEN = "q3Jd8xV2kP9mWzL4tR7yB1nC6hF0aS5e";

export const STORY_DISCORD_SERVER_ICON =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 36 36'><rect width='36' height='36' rx='8' fill='%23166534'/><text x='18' y='24' font-family='sans-serif' font-size='16' font-weight='700' text-anchor='middle' fill='white'>N</text></svg>";

export const storyDiscordRow = (overrides: Partial<ChatImportRow> = {}) =>
  storyLatestRow({
    id: "import-discord",
    provider: "discord",
    sourceWorkspaceId: "1180000000000000001",
    sourceWorkspaceName: "Northwind Builders",
    sourceWorkspaceDomain: null,
    sourceEmailDomain: null,
    sourceWorkspaceIconUrl: null,
    joinToken: STORY_JOIN_TOKEN,
    ...overrides,
  });

const discordPerson = (id: string, displayName: string, username: string) =>
  storyPerson({ id, displayName, username, email: null, inviteDecision: "skip" });

export const STORY_DISCORD_WAITING_PEOPLE = [
  discordPerson("ada", "Ada", "ada.builds"),
  discordPerson("bram", "Bram Okafor", "bramo"),
  discordPerson("cleo", "Cleo Park", "cleopatrick"),
  discordPerson("dev", "Devi Raman", "devi"),
  discordPerson("eli", "Eli Novak", "eli_n"),
  discordPerson("fern", "Fernanda Ruiz", "fern.r"),
];

export const STORY_DISCORD_PEOPLE = [
  ...STORY_DISCORD_WAITING_PEOPLE,
  storyPerson({
    id: "gus",
    displayName: "Gus Lindqvist",
    username: "gusl",
    email: null,
    inviteStatus: "joined",
    matchedMemberId: "member-gus",
  }),
  storyPerson({ id: "hana", displayName: "Hana Ito", username: "hana", email: null }),
];

export const STORY_DISCORD_ALLOWED_PEOPLE = Array.map(STORY_DISCORD_PEOPLE, (person) => ({
  ...person,
  inviteDecision: "invite" as const,
}));
