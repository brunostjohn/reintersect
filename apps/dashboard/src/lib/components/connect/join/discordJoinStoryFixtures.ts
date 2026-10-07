// i18n-ignore-file: storybook fixtures
import type {
  ChosenChannel,
  DiscordChannelPermission,
  DiscordForumTag,
  DiscordInstallation,
  DiscordInstallCategory,
  DiscordInstallChannel,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Record } from "effect";
import { STORY_INVITE } from "./joinStoryFixtures";

export const STORY_DISCORD_INSTALLATION: DiscordInstallation = {
  guildName: "Acme Robotics",
  guildIconUrl: null,
};

export const STORY_DISCORD_LONG_INSTALLATION: DiscordInstallation = {
  guildName: "Acme Robotics Community, Partners and Open Source Contributors",
  guildIconUrl: null,
};

const discordChannel = (
  id: string,
  name: string,
  overrides: Partial<DiscordInstallChannel> = {},
): DiscordInstallChannel => ({
  id,
  name,
  kind: "text",
  private: false,
  missing: [],
  requireTag: false,
  tags: [],
  connectedElsewhere: false,
  ...overrides,
});

export const STORY_FORUM_TAGS: ReadonlyArray<DiscordForumTag> = [
  { id: "1300000000000000001", name: "Question", moderated: false },
  { id: "1300000000000000002", name: "Bug report", moderated: false },
  { id: "1300000000000000003", name: "Feature request", moderated: false },
  { id: "1300000000000000004", name: "Staff answer", moderated: true },
];

export const STORY_DISCORD_TEXT = discordChannel("1200000000000000001", "acme-shared");

export const STORY_DISCORD_ANNOUNCEMENT = discordChannel("1200000000000000002", "releases", {
  kind: "announcement",
});

export const STORY_DISCORD_PRIVATE = discordChannel("1200000000000000003", "partner-ops", {
  private: true,
});

export const STORY_DISCORD_FORUM = discordChannel("1200000000000000004", "Support", {
  kind: "forum",
  requireTag: true,
  tags: STORY_FORUM_TAGS,
});

export const STORY_DISCORD_OPTIONAL_TAG_FORUM = discordChannel("1200000000000000005", "Ideas", {
  kind: "forum",
  tags: STORY_FORUM_TAGS,
});

export const STORY_DISCORD_MEDIA = discordChannel("1200000000000000006", "screenshots", {
  kind: "media",
});

export const STORY_DISCORD_CONNECTED_ELSEWHERE = discordChannel(
  "1200000000000000007",
  "vendor-sync",
  { connectedElsewhere: true },
);

export const STORY_DISCORD_MISSING_WEBHOOKS = discordChannel("1200000000000000008", "partners", {
  missing: ["ManageWebhooks"],
});

export const STORY_DISCORD_MISSING_MANY = discordChannel("1200000000000000009", "read-only-news", {
  kind: "announcement",
  missing: ["SendMessages", "SendMessagesInThreads", "CreatePublicThreads", "AddReactions"],
});

export const STORY_DISCORD_MODERATED_ONLY_FORUM = discordChannel(
  "1200000000000000010",
  "Staff notes",
  {
    kind: "forum",
    requireTag: true,
    tags: [{ id: "1300000000000000005", name: "Staff only", moderated: true }],
  },
);

export const STORY_DISCORD_LONG_NAME = discordChannel(
  "1200000000000000011",
  "partner-escalations-and-incident-follow-ups-for-the-launch-week-with-acme",
  { private: true, missing: ["PinMessages"] },
);

const BLOCKED_CHANNEL_NAMES: Record.ReadonlyRecord<DiscordChannelPermission, string> = {
  SendMessages: "read-only-lobby",
  SendMessagesInThreads: "no-thread-replies",
  CreatePublicThreads: "no-new-threads",
  ReadMessageHistory: "no-history",
  AddReactions: "no-reactions",
  ManageWebhooks: "partners",
  EmbedLinks: "no-embeds",
  PinMessages: "no-pins",
};

export const STORY_DISCORD_BLOCKED_BY_PERMISSION = Array.map(
  Record.toEntries(BLOCKED_CHANNEL_NAMES),
  ([permission, name], index) =>
    discordChannel(`12000000000000001${String(index).padStart(2, "0")}`, name, {
      missing: [permission],
    }),
);

export const STORY_DISCORD_CATEGORIES: ReadonlyArray<DiscordInstallCategory> = [
  {
    id: null,
    name: null,
    channels: [discordChannel("1200000000000000012", "welcome"), STORY_DISCORD_ANNOUNCEMENT],
  },
  {
    id: "1100000000000000001",
    name: "Partners",
    channels: [
      STORY_DISCORD_TEXT,
      STORY_DISCORD_PRIVATE,
      STORY_DISCORD_MISSING_WEBHOOKS,
      STORY_DISCORD_CONNECTED_ELSEWHERE,
    ],
  },
  {
    id: "1100000000000000002",
    name: "Help",
    channels: [STORY_DISCORD_FORUM, STORY_DISCORD_OPTIONAL_TAG_FORUM, STORY_DISCORD_MEDIA],
  },
  {
    id: "1100000000000000003",
    name: "Archive",
    channels: [STORY_DISCORD_MISSING_MANY, STORY_DISCORD_MODERATED_ONLY_FORUM],
  },
];

export const STORY_DISCORD_ONE_CHANNEL: ReadonlyArray<DiscordInstallCategory> = [
  { id: null, name: null, channels: [STORY_DISCORD_TEXT] },
];

export const STORY_DISCORD_EVERY_BLOCK: ReadonlyArray<DiscordInstallCategory> = [
  {
    id: "1100000000000000010",
    name: "Missing permissions",
    channels: [
      ...STORY_DISCORD_BLOCKED_BY_PERMISSION,
      discordChannel("1200000000000000200", "forum-needs-posts", {
        kind: "forum",
        missing: ["SendMessages"],
      }),
      discordChannel("1200000000000000201", "media-needs-replies", {
        kind: "media",
        missing: ["SendMessagesInThreads"],
      }),
      STORY_DISCORD_MISSING_MANY,
    ],
  },
  {
    id: "1100000000000000011",
    name: "Other reasons",
    channels: [STORY_DISCORD_CONNECTED_ELSEWHERE, STORY_DISCORD_MODERATED_ONLY_FORUM],
  },
];

export const STORY_DISCORD_LONG_NAMES: ReadonlyArray<DiscordInstallCategory> = [
  {
    id: "1100000000000000020",
    name: "Launch week partner escalations, incident follow-ups and release coordination",
    channels: [
      STORY_DISCORD_LONG_NAME,
      discordChannel(
        "1200000000000000300",
        "Questions about the integration, the API and everything in between",
        { kind: "forum", requireTag: true, tags: STORY_FORUM_TAGS },
      ),
      discordChannel("1200000000000000301", "general-discussion-for-everyone-in-the-community"),
    ],
  },
];

const KINDS = ["text", "text", "text", "announcement", "forum", "media"] as const;

export const STORY_DISCORD_LARGE_SERVER: ReadonlyArray<DiscordInstallCategory> = Array.makeBy(
  12,
  (category) => ({
    id: `11000000000000001${String(category).padStart(2, "0")}`,
    name: `Team ${category + 1}`,
    channels: Array.makeBy(25, (index) => {
      const kind = KINDS[index % KINDS.length] ?? "text";
      const forumLike = kind === "forum" || kind === "media";

      return discordChannel(
        `1200000000${String(category).padStart(3, "0")}${String(index).padStart(6, "0")}`,
        `team-${category + 1}-channel-${index + 1}`,
        {
          kind,
          private: index % 7 === 3,
          missing: index % 9 === 5 ? ["ManageWebhooks"] : [],
          requireTag: forumLike && index % 2 === 0,
          tags: forumLike ? STORY_FORUM_TAGS : [],
          connectedElsewhere: index === 11 && category === 2,
        },
      );
    }),
  }),
);

export const STORY_DISCORD_CHOSEN: ChosenChannel = {
  channelName: "acme-shared",
  readOnlyUrl:
    "https://shared.reintersect.com/connect/0c5d4a3e-9b1f-4f63-8f0c-4a6f1d2b7e11/kQ2m7v0xR8yJ3pZ1aN5cW9sT4dL6hF",
};

export const STORY_DISCORD_CHOSEN_FORUM: ChosenChannel = {
  ...STORY_DISCORD_CHOSEN,
  channelName: "Support",
};

export const STORY_DISCORD_CONTEXT = m.connect_join_picker_context({
  theirWorkspace: STORY_DISCORD_INSTALLATION.guildName,
  circle: STORY_INVITE.circleName,
  workspace: STORY_INVITE.hostWorkspaceName,
});
