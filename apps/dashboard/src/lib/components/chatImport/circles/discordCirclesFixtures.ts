import type { CircleDraftChannel, CircleDraftGroupSource, CirclesDraftSource } from "./types";

const DISCORD_STORY_WINDOW_DAYS = 90;

const members = (count: number, offset = 0) =>
  Array.from({ length: count }, (_, index) => `${4_100_000 + index + offset}`);

const discordChannel = (
  id: string,
  overrides: Partial<CircleDraftChannel> = {},
): CircleDraftChannel => ({
  id,
  sourceChannelId: id,
  sourceParentId: null,
  kind: "text",
  name: id,
  categoryName: null,
  postCount: null,
  topic: "",
  purpose: "",
  memberSourceIds: [],
  groupId: null,
  skipReason: null,
  isPrivate: false,
  isGeneral: false,
  decision: overrides.groupId ? "keep" : "skip",
  proposedReason: null,
  needsReview: false,
  membersUnknown: false,
  sampledMessageCount: null,
  botMessageCount: null,
  humanAuthorCount: null,
  botNames: [],
  activityCoveredSince: null,
  newestMessageAt: null,
  recentMessageCount: null,
  activeDaysInWindow: null,
  activityProbedAt: null,
  sharedWithTeamIds: [],
  ...overrides,
});

export const DISCORD_STORY_GROUPS: readonly CircleDraftGroupSource[] = [
  {
    id: "cdgroupgeneral00000000001",
    name: "General",
    emoji: "🌀",
    isGeneral: true,
    proposedReason: null,
    teamId: "cdteamgeneral000000000001",
    createVisibility: null,
  },
  {
    id: "cdgroupengineering0000001",
    name: "Engineering",
    emoji: "🛠️",
    isGeneral: false,
    proposedReason: "The Engineering category and the bug forum share most of their posters.",
    teamId: null,
    createVisibility: null,
  },
  {
    id: "cdgroupdesign000000000001",
    name: "Design",
    emoji: "🎨",
    isGeneral: false,
    proposedReason: "Critique, screenshots and feedback threads come from the same few people.",
    teamId: null,
    createVisibility: null,
  },
  {
    id: "cdgroupcommunity000000001",
    name: "Community",
    emoji: "💬",
    isGeneral: false,
    proposedReason: "Help posts and introductions are where new members start.",
    teamId: null,
    createVisibility: null,
  },
];

export const DISCORD_ENGINEERING = {
  kind: "circle",
  key: "cdgroupengineering0000001",
} as const;

export const DISCORD_DESIGN = { kind: "circle", key: "cdgroupdesign000000000001" } as const;

const [general, engineering, design, community] = DISCORD_STORY_GROUPS.map(({ id }) => id);

const LAST_WEEK = Date.UTC(2026, 8, 27, 15);

export const DISCORD_STORY_CHANNELS: readonly CircleDraftChannel[] = [
  discordChannel("cdchgeneral00000000000001", {
    name: "general",
    categoryName: "Start here",
    memberSourceIds: members(64),
    groupId: general,
    isGeneral: true,
    newestMessageAt: LAST_WEEK,
  }),
  discordChannel("cdchannouncements00000001", {
    kind: "announcement",
    name: "announcements",
    categoryName: "Start here",
    memberSourceIds: members(6),
    groupId: general,
  }),
  discordChannel("cdchengineering0000000001", {
    name: "engineering",
    categoryName: "Engineering",
    memberSourceIds: members(18),
    groupId: engineering,
    newestMessageAt: LAST_WEEK,
  }),
  discordChannel("cdchdeploys00000000000001", {
    name: "deploys",
    categoryName: "Engineering",
    memberSourceIds: members(9, 3),
    groupId: engineering,
  }),
  discordChannel("cdchbugreports00000000001", {
    kind: "forum",
    name: "bug-reports",
    categoryName: "Engineering",
    postCount: 48,
    memberSourceIds: members(22, 2),
    groupId: engineering,
  }),
  discordChannel("cdchleads0000000000000001", {
    name: "leads",
    memberSourceIds: members(4),
    groupId: engineering,
    isPrivate: true,
    needsReview: true,
  }),
  discordChannel("cdchpairing00000000000001", {
    kind: "voice",
    name: "Pairing",
    categoryName: "Engineering",
    memberSourceIds: members(5, 4),
    groupId: engineering,
  }),
  discordChannel("cdchdesign000000000000001", {
    name: "design",
    categoryName: "Design",
    memberSourceIds: members(7, 20),
    groupId: design,
  }),
  discordChannel("cdchdesignfeedback0000001", {
    kind: "forum",
    name: "design-feedback",
    categoryName: "Design",
    postCount: 23,
    memberSourceIds: members(11, 18),
    groupId: design,
  }),
  discordChannel("cdchscreenshots0000000001", {
    kind: "media",
    name: "screenshots",
    categoryName: "Design",
    postCount: 112,
    memberSourceIds: members(9, 21),
    groupId: design,
  }),
  discordChannel("cdchhelp00000000000000001", {
    kind: "forum",
    name: "help",
    categoryName: "Community",
    postCount: 310,
    memberSourceIds: members(140, 30),
    groupId: community,
  }),
  discordChannel("cdchintroductions00000001", {
    name: "introductions",
    categoryName: "Community",
    memberSourceIds: members(85, 30),
    groupId: community,
  }),
  discordChannel("cdchlaunchweek00000000001", {
    name: "launch-week",
    categoryName: "Events",
    memberSourceIds: members(26, 10),
    groupId: community,
    decision: "fold",
    proposedReason: "One week of launch chatter, from the countdown to the recap.",
  }),
  discordChannel("cdchtownhall0000000000001", {
    kind: "stage",
    name: "Town hall",
    categoryName: "Community",
    memberSourceIds: members(40, 30),
    skipReason: "empty",
  }),
  discordChannel("cdchgithub000000000000001", {
    name: "github",
    categoryName: "Engineering",
    memberSourceIds: members(3),
    skipReason: "botFeed",
    sampledMessageCount: 100,
    botMessageCount: 100,
    humanAuthorCount: 0,
    botNames: ["GitHub"],
  }),
  discordChannel("cdchmodlog000000000000001", {
    name: "mod-log",
    categoryName: "Moderation",
    memberSourceIds: members(3),
    isPrivate: true,
    skipReason: "botFeed",
    sampledMessageCount: 100,
    botMessageCount: 97,
    humanAuthorCount: 1,
    botNames: ["Carl-bot", "MEE6"],
  }),
  discordChannel("cdchofftopic0000000000001", {
    name: "off-topic",
    categoryName: "Community",
    memberSourceIds: members(52, 30),
    skipReason: "user",
  }),
];

export const DISCORD_STORY_SOURCE: CirclesDraftSource = {
  groups: DISCORD_STORY_GROUPS,
  channels: DISCORD_STORY_CHANNELS,
  windowDays: DISCORD_STORY_WINDOW_DAYS,
};

const thread = (id: string, overrides: Partial<CircleDraftChannel>) =>
  discordChannel(id, {
    kind: "privateThread",
    isPrivate: true,
    skipReason: "private",
    decision: "skip",
    ...overrides,
  });

export const DISCORD_STORY_THREADS: readonly CircleDraftChannel[] = [
  thread("cdthhiringplan00000000001", {
    name: "Q4 hiring plan",
    sourceParentId: "cdchleads0000000000000001",
    memberSourceIds: members(3),
    newestMessageAt: LAST_WEEK,
  }),
  thread("cdthoffsite00000000000001", {
    name: "Offsite budget",
    sourceParentId: "cdchgeneral00000000000001",
    memberSourceIds: members(5, 8),
  }),
  thread("cdthrenewal00000000000001", {
    name: "Payments provider contract renewal, pricing changes and what we tell the board in November",
    sourceParentId: "cdchengineering0000000001",
    memberSourceIds: members(2, 14),
    newestMessageAt: LAST_WEEK,
  }),
  thread("cdthunknown00000000000001", {
    name: "Moderator notes",
    sourceParentId: "cdchmodlog000000000000001",
    memberSourceIds: [],
    membersUnknown: true,
  }),
];

export const DISCORD_THREADS_SOURCE: CirclesDraftSource = {
  ...DISCORD_STORY_SOURCE,
  channels: [...DISCORD_STORY_CHANNELS, ...DISCORD_STORY_THREADS],
};

export const DISCORD_EXPORT_SOURCE: CirclesDraftSource = {
  ...DISCORD_STORY_SOURCE,
  channels: DISCORD_STORY_CHANNELS.map((channel) => ({ ...channel, isPrivate: true })),
};

const MANY_PRIVATE_NAMES = [
  "leadership",
  "board-prep",
  "comp-and-levels-review-for-the-engineering-and-design-teams",
  "hiring-loop",
  "legal-hold",
  "security-incidents",
  "fundraising",
  "investor-updates",
  "people-ops",
  "acquisition-talks-with-the-company-we-do-not-name-yet",
  "perf-reviews",
  "exec-offsite",
];

export const DISCORD_MANY_PRIVATE_SOURCE: CirclesDraftSource = {
  ...DISCORD_STORY_SOURCE,
  channels: [
    ...DISCORD_STORY_CHANNELS,
    ...MANY_PRIVATE_NAMES.map((name, index) =>
      discordChannel(`cdchprivate${String(index).padStart(14, "0")}`, {
        name,
        memberSourceIds: members(3 + (index % 4), index),
        groupId: engineering,
        isPrivate: true,
      }),
    ),
  ],
};
