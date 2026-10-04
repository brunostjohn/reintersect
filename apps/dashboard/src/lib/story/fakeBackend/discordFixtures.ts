// i18n-ignore-file: storybook playground

import type { ChatImportChannelRow } from "$lib/components/chatImport/types";
import type { SlackWorkspaceSeed, WorkspaceChannelSeed, WorkspacePersonSeed } from "./types";

export interface DiscordChannelDetail {
  readonly kind: ChatImportChannelRow["kind"];
  readonly categoryName: string | null;
  readonly postCount: number | null;
}

export interface DiscordFailurePlan {
  readonly markdownRenderedFirstExport: boolean;
  readonly botRemovedDuringHistory: boolean;
}

export const NO_DISCORD_FAILURES: DiscordFailurePlan = {
  markdownRenderedFirstExport: false,
  botRemovedDuringHistory: false,
};

export const LUMEN_SERVER_ICON =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 36 36'><rect width='36' height='36' rx='8' fill='%230f766e'/><text x='18' y='24' font-family='sans-serif' font-size='16' font-weight='700' text-anchor='middle' fill='white'>L</text></svg>";

const TEXT: DiscordChannelDetail = { kind: "text", categoryName: null, postCount: null };

interface ChannelSeedOptions extends Partial<WorkspaceChannelSeed> {
  readonly detail?: Partial<DiscordChannelDetail>;
}

const channel = (
  name: string,
  group: string | null,
  messages: number,
  { detail, ...overrides }: ChannelSeedOptions = {},
) => ({
  seed: {
    name,
    group,
    messages,
    topic: "",
    purpose: "",
    memberCount: 8 + (name.length % 7),
    isPrivate: false,
    isGeneral: false,
    isArchived: false,
    skipReason: null,
    sharedWith: [],
    ...overrides,
  } satisfies WorkspaceChannelSeed,
  detail: { ...TEXT, ...detail },
});

const LUMEN_CHANNELS = [
  channel("announcements", "general", 12, {
    detail: { kind: "announcement", categoryName: "Start here" },
    topic: "Releases and news. Only mods post here.",
  }),
  channel("general", "general", 164, {
    isGeneral: true,
    memberCount: 24,
    detail: { categoryName: "Start here" },
    topic: "Say hi. Keep it friendly.",
  }),
  channel("introductions", "general", 21, { detail: { categoryName: "Start here" } }),
  channel("help", "support", 0, {
    detail: { kind: "forum", categoryName: "Community", postCount: 42 },
    topic: "One post per question, please.",
  }),
  channel("feedback", "product", 0, {
    detail: { kind: "forum", categoryName: "Community", postCount: 18 },
  }),
  channel("showcase", "product", 0, {
    detail: { kind: "media", categoryName: "Community", postCount: 9 },
  }),
  channel("off-topic", "social", 58, { detail: { categoryName: "Community" } }),
  channel("engineering", "engineering", 140, { detail: { categoryName: "Team" } }),
  channel("deploys", "engineering", 44, { detail: { categoryName: "Team" } }),
  channel("design", "design", 52, { detail: { categoryName: "Team" } }),
  channel("leadership", "leadership", 19, {
    isPrivate: true,
    memberCount: 4,
    detail: { categoryName: "Team" },
  }),
  channel("lounge", "social", 15, { detail: { kind: "voice", categoryName: "Voice" } }),
  channel("github-feed", null, 0, {
    skipReason: "botFeed",
    memberCount: 3,
    detail: { categoryName: "Team" },
  }),
];

export const LUMEN_CHANNEL_DETAILS: ReadonlyMap<string, DiscordChannelDetail> = new Map(
  LUMEN_CHANNELS.map(({ seed, detail }) => [seed.name, detail]),
);

const person = (
  key: string,
  displayName: string,
  overrides: Partial<WorkspacePersonSeed> = {},
): WorkspacePersonSeed => ({
  key,
  displayName,
  realName: displayName,
  title: "",
  email: null,
  isAdmin: false,
  isGuest: false,
  isBot: false,
  matchedMember: false,
  matchedUser: false,
  tz: "Europe/Dublin",
  ...overrides,
});

const LUMEN_PEOPLE: ReadonlyArray<WorkspacePersonSeed> = [
  person("maya", "Maya Chen", { isAdmin: true, matchedMember: true, email: "maya@acme.com" }),
  person("omar", "Omar Haddad", { isAdmin: true }),
  person("priya", "Priya Raman"),
  person("jonas", "Jonas Weber"),
  person("aiko", "Aiko Tanaka"),
  person("diego", "Diego Alvarez", { matchedUser: true }),
  person("sofia", "Sofia Rossi"),
  person("kwame", "Kwame Mensah"),
  person("hannah", "Hannah Kim"),
  person("elif", "Elif Demir"),
  person("ravi", "Ravi Patel"),
  person("zoe", "Zoe Adams"),
  person("mee6", "MEE6", { isBot: true }),
  person("github", "GitHub", { isBot: true }),
];

export const LUMEN_USERNAMES: ReadonlyMap<string, string> = new Map([
  ["maya", "maya.chen"],
  ["omar", "omarh"],
  ["priya", "priya.codes"],
  ["jonas", "jonas_w"],
  ["aiko", "aiko"],
  ["diego", "diegoalv"],
  ["sofia", "sofiarossi"],
  ["kwame", "kwame.m"],
  ["hannah", "hannahk"],
  ["elif", "elifdemir"],
  ["ravi", "ravi.p"],
  ["zoe", "zoe_adams"],
]);

export const LUMEN_SERVER: SlackWorkspaceSeed = {
  teamId: "1100000000000000001",
  teamName: "Lumen Labs",
  teamDomain: "",
  emailDomain: "",
  iconUrl: LUMEN_SERVER_ICON,
  channels: LUMEN_CHANNELS.map(({ seed }) => seed),
  sharedTeams: [],
  groups: [
    { key: "general", name: "General", emoji: "🌀", reason: null, isGeneral: true },
    {
      key: "support",
      name: "Help desk",
      emoji: "🛟",
      reason: "The help forum gets its own circle so every question stays a conversation.",
      isGeneral: false,
    },
    {
      key: "product",
      name: "Product",
      emoji: "🧭",
      reason: "Feedback and showcase posts come from the same people talking about the roadmap.",
      isGeneral: false,
    },
    {
      key: "engineering",
      name: "Engineering",
      emoji: "🛠️",
      reason: "engineering and deploys share most members and talk about the same releases.",
      isGeneral: false,
    },
    {
      key: "design",
      name: "Design",
      emoji: "🎨",
      reason: "A focused team channel, kept as its own circle.",
      isGeneral: false,
    },
    {
      key: "leadership",
      name: "Leadership",
      emoji: "🔒",
      reason: "Private to four people, so it stays a private circle.",
      isGeneral: false,
    },
    {
      key: "social",
      name: "Lounge",
      emoji: "☕",
      reason: "off-topic and the lounge voice chat are both for hanging out.",
      isGeneral: false,
    },
  ],
  people: LUMEN_PEOPLE,
  customEmojiCount: 24,
  customEmojiSkipped: 1,
  bookmarks: 0,
  threadsTotal: 96,
  repliesTotal: 410,
  conversationsPromoted: 61,
  filesTotal: 38,
  detectedIntegrations: [],
  snapshotMs: 1800,
  proposalMs: 2500,
};

const workspaceMember = (key: string, name: string) => ({
  id: `cmember${key}`,
  user: { name, email: `${key}@acme.com`, image: null },
});

export const LUMEN_WORKSPACE_MEMBERS = [
  workspaceMember("maya", "Maya Chen"),
  workspaceMember("omar", "Omar Haddad"),
  workspaceMember("noor", "Noor Haddad"),
  workspaceMember("sam", "Sam Okafor"),
];
