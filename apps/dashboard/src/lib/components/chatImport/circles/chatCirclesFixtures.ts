import type {
  CircleDraftChannel,
  CircleDraftGroupSource,
  CirclesDraftSource,
  ExistingCircle,
} from "./types";
import { STORY_CHANNELS, STORY_GROUPS, STORY_WINDOW_DAYS } from "./circlesStoryFixtures";

export const CHAT_ENGINEERING = { kind: "circle", key: "cgroupengineering00000001" } as const;

export const CHAT_DESIGN = { kind: "circle", key: "cgroupdesign0000000000001" } as const;

export const CHAT_CUSTOMERS = { kind: "circle", key: "cgroupcustomers000000001" } as const;

export const CHAT_ANNOUNCEMENTS = { kind: "circle", key: "cgroupannouncements00001" } as const;

export const CHAT_RELEASES = { kind: "circle", key: "cgroupreleases0000000001" } as const;

const DESIGN_CIRCLE: ExistingCircle = {
  id: "cteamdesign00000000000001",
  name: "Design",
  emoji: "🎨",
  visibility: "public",
  kind: "chat",
  joined: true,
};

const RELEASES_CIRCLE: ExistingCircle = {
  id: "cteamreleases000000000001",
  name: "Release notes",
  emoji: "📣",
  visibility: "public",
  kind: "posts",
  joined: true,
};

const LEADERSHIP_CIRCLE: ExistingCircle = {
  id: "cteamleadership0000000001",
  name: "Leadership",
  emoji: "🧭",
  visibility: "private",
  kind: "chat",
  joined: true,
};

const RESEARCH_CIRCLE: ExistingCircle = {
  id: "cteamresearch000000000001",
  name: "Research",
  emoji: "🔬",
  visibility: "public",
  kind: "chat",
  joined: false,
};

export const CHAT_EXISTING_CIRCLES: readonly ExistingCircle[] = [
  DESIGN_CIRCLE,
  LEADERSHIP_CIRCLE,
  RELEASES_CIRCLE,
  RESEARCH_CIRCLE,
];

const teamOf = ({ id, name, emoji, visibility, kind }: ExistingCircle) => ({
  id,
  name,
  emoji,
  visibility,
  kind,
});

const CHAT_GROUP_FIELDS: Readonly<Record<string, Partial<CircleDraftGroupSource>>> = {
  [CHAT_ENGINEERING.key]: { kind: "chat" },
  [CHAT_DESIGN.key]: {
    kind: "chat",
    teamId: DESIGN_CIRCLE.id,
    team: teamOf(DESIGN_CIRCLE),
    matchSource: "name",
    matchFacts: { nameScore: 1, sharedMembers: 4, memberOverlap: 0.8 },
  },
  [CHAT_CUSTOMERS.key]: {
    kind: "chat",
    matchFacts: {
      passedOver: { teamId: "cteamcustomers00000000001", reason: "postsOnly", name: "Customers" },
    },
  },
};

const ANNOUNCEMENTS_GROUP: CircleDraftGroupSource = {
  id: CHAT_ANNOUNCEMENTS.key,
  name: "Announcements",
  emoji: "📣",
  isGeneral: false,
  proposedReason: null,
  teamId: null,
  createVisibility: null,
  kind: "posts",
};

const RELEASES_GROUP: CircleDraftGroupSource = {
  id: CHAT_RELEASES.key,
  name: "Releases",
  emoji: "🚢",
  isGeneral: false,
  proposedReason: null,
  teamId: RELEASES_CIRCLE.id,
  createVisibility: null,
  kind: "posts",
  team: teamOf(RELEASES_CIRCLE),
  matchSource: "previousImport",
};

const CHANNEL_KIND_FIELDS: Readonly<Record<string, Partial<CircleDraftChannel>>> = {
  cchengineering00000000001: { proposedKind: "chat", kindSource: "shape" },
  cchdeploys000000000000001: { proposedKind: "chat", kindSource: "fallback" },
  cchincidents0000000000001: { proposedKind: "chat", kindSource: "shape" },
  cchdesign0000000000000001: { proposedKind: "chat", kindSource: "model" },
  cchdesigncrit000000000001: { proposedKind: "chat", kindSource: "shape" },
  cchsales00000000000000001: { proposedKind: "chat", kindSource: "shape" },
  cchsupport000000000000001: { proposedKind: "chat", kindSource: "shape" },
  cchlegalprivate0000000001: { proposedKind: "chat", kindSource: "fallback" },
};

const [template] = STORY_CHANNELS;

const extraChannel = (
  id: string,
  overrides: Partial<CircleDraftChannel>,
): readonly CircleDraftChannel[] =>
  template ? [{ ...template, id, sourceChannelId: id, isGeneral: false, ...overrides }] : [];

export const CHAT_STORY_SOURCE: CirclesDraftSource = {
  chat: true,
  windowDays: STORY_WINDOW_DAYS,
  groups: [
    ...STORY_GROUPS.map((group) => ({ ...group, ...CHAT_GROUP_FIELDS[group.id] })),
    ANNOUNCEMENTS_GROUP,
    RELEASES_GROUP,
  ],
  channels: [
    ...STORY_CHANNELS.map((channel) => ({ ...channel, ...CHANNEL_KIND_FIELDS[channel.id] })),
    ...extraChannel("cchannouncements00000001", {
      name: "announcements",
      purpose: "Company news. Replies in threads.",
      groupId: CHAT_ANNOUNCEMENTS.key,
      decision: "keep",
      proposedKind: "posts",
      kindSource: "metadata",
    }),
    ...extraChannel("cchreleases0000000000001", {
      name: "releases",
      purpose: "What shipped this week.",
      groupId: CHAT_RELEASES.key,
      decision: "keep",
      proposedKind: "posts",
      kindSource: "shape",
    }),
  ],
};

export const CHAT_LEADERSHIP_ID = LEADERSHIP_CIRCLE.id;

export const CHAT_RESEARCH_ID = RESEARCH_CIRCLE.id;

export const intoExisting = (teamId: string) =>
  CHAT_EXISTING_CIRCLES.find((circle) => circle.id === teamId);
