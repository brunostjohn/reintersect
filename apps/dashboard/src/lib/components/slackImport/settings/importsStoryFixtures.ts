import type {
  SlackImportExportPartRow,
  SlackImportHistoryRow,
  SlackImportLatestRow,
  SlackImportRow,
} from "$lib/components/slackImport/types";
import { Array, Option, Struct } from "effect";
import {
  storyExportPart,
  storyImportRow,
} from "$lib/components/slackImport/story/slackStoryFixtures";

type StoryTeam = NonNullable<SlackImportLatestRow["groups"][number]["team"]>;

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
  external: false,
  postCount: 0,
  eventCount: 0,
  orgId: "organization-story",
  latestActivityId: null,
});

export const storyLatestRow = (overrides: Partial<SlackImportRow> = {}): SlackImportLatestRow => {
  const row = storyImportRow({ createdAt: STORY_STARTED_AT, ...overrides });

  return {
    ...row,
    groups: Array.map(row.groups, (group) => ({
      ...group,
      team: group.teamId ? storyTeam(group.id, group.name) : undefined,
    })),
  };
};

export const storyHistoryRow = (row: SlackImportLatestRow): SlackImportHistoryRow => ({
  ...Struct.omit(row, "channels"),
  groups: Array.filterMap(row.groups, (group) =>
    group.confirmed && group.teamId !== null
      ? Option.some(Struct.omit(group, "channels"))
      : Option.none(),
  ),
});

interface StoryStoredPartOptions {
  readonly id: string;
  readonly status: SlackImportExportPartRow["status"];
  readonly importId?: string;
}

export const storyStoredPart = ({
  id,
  status,
  importId = "import-story",
}: StoryStoredPartOptions): SlackImportExportPartRow => ({
  ...storyExportPart(id, status),
  importId,
  uploadedAt: STORY_STARTED_AT,
});

export const storyDeletedPart = (id: string): SlackImportExportPartRow => ({
  ...storyStoredPart({ id, status: "imported" }),
  objectDeletedAt: STORY_STARTED_AT + DAY_MS,
});

export const storyPastRow = (
  id: string,
  overrides: Partial<SlackImportRow> = {},
): SlackImportHistoryRow =>
  storyHistoryRow(
    storyLatestRow({
      id,
      createdAt: STORY_STARTED_AT - 30 * DAY_MS,
      activeOrganizationId: null,
      ...overrides,
    }),
  );
