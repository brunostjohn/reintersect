import { Array, Option, pipe } from "effect";

export const FAKE_DISCORD_GUILD_NAME = "Fake Discord";

export const FAKE_DISCORD_GUILD_ICON = "f4ced15c0d1c0ffee0000000000000a1";

const VIEW_AND_SEND = "68608";

const ADMINISTRATOR = "8";

const VIEW_CHANNEL = "1024";

const JOINED_AT = "2025-01-15T10:00:00.000000+00:00";

export interface FakeDiscordUser {
  readonly id: string;
  readonly username: string;
  readonly global_name: string | null;
  readonly avatar: string | null;
  readonly discriminator: "0";
  readonly bot: boolean;
}

const user = (id: string, username: string, globalName: string | null, avatar: string | null) =>
  ({
    id,
    username,
    global_name: globalName,
    avatar,
    discriminator: "0",
    bot: false,
  }) satisfies FakeDiscordUser;

export const FAKE_DISCORD_PEOPLE = {
  ada: user("1046811009574916126", "ada", "Ada Lovelace", "5a1d2c3b4e5f60718293a4b5c6d7e8f9"),
  grace: user("1046811009574916127", "grace", "Grace Hopper", null),
  linus: user("1046811009574916128", "linus", "Linus Pauling", null),
  margaret: user("1046811009574916129", "margaret", "Margaret Hamilton", null),
};

export const FAKE_DISCORD_BOTS = {
  weatherly: { ...user("1046811009574916130", "Weatherly", null, null), bot: true },
  reintersect: { ...user("1046811009574916131", "Reintersect", null, null), bot: true },
};

export const FAKE_DISCORD_WEBHOOK = {
  ...user("1046811009574916140", "GitHub", null, null),
  bot: true,
};

export const FAKE_DISCORD_INSTALLER = FAKE_DISCORD_PEOPLE.ada;

export const FAKE_DISCORD_ROLES = {
  maintainers: "1046811009574916200",
  admins: "1046811009574916201",
  bot: "1046811009574916202",
};

export const FAKE_DISCORD_EMOJI = {
  shipit: "1130000000000000001",
  partyparrot: "1130000000000000002",
};

export const FAKE_DISCORD_CHANNELS = {
  textCategory: "1100000000000000100",
  general: "1100000000000000101",
  engineering: "1100000000000000102",
  announcements: "1100000000000000103",
  leads: "1100000000000000104",
  deploys: "1100000000000000105",
  communityCategory: "1100000000000000110",
  help: "1100000000000000111",
  bookClub: "1100000000000000112",
  voiceCategory: "1100000000000000120",
  lounge: "1100000000000000121",
};

export const FAKE_DISCORD_HELP_TAGS = { bug: "1140000000000000001", idea: "1140000000000000002" };

const MEMBER_ROLES: ReadonlyArray<readonly [FakeDiscordUser, ReadonlyArray<string>]> = [
  [FAKE_DISCORD_PEOPLE.ada, [FAKE_DISCORD_ROLES.admins, FAKE_DISCORD_ROLES.maintainers]],
  [FAKE_DISCORD_PEOPLE.grace, [FAKE_DISCORD_ROLES.maintainers]],
  [FAKE_DISCORD_PEOPLE.linus, []],
  [FAKE_DISCORD_PEOPLE.margaret, []],
  [FAKE_DISCORD_BOTS.weatherly, []],
  [FAKE_DISCORD_BOTS.reintersect, [FAKE_DISCORD_ROLES.bot]],
];

export const FAKE_DISCORD_MEMBERS = Array.map(MEMBER_ROLES, ([member, roleIds]) => ({
  user: member,
  nick: null,
  avatar: null,
  roles: roleIds,
  joined_at: JOINED_AT,
}));

const roles = (guildId: string) => [
  { id: guildId, name: "@everyone", permissions: VIEW_AND_SEND, position: 0, managed: false },
  {
    id: FAKE_DISCORD_ROLES.maintainers,
    name: "Maintainers",
    permissions: VIEW_AND_SEND,
    position: 1,
    managed: false,
  },
  {
    id: FAKE_DISCORD_ROLES.admins,
    name: "Admins",
    permissions: ADMINISTRATOR,
    position: 2,
    managed: false,
  },
  {
    id: FAKE_DISCORD_ROLES.bot,
    name: "Reintersect",
    permissions: ADMINISTRATOR,
    position: 3,
    managed: true,
  },
];

const emojis = [
  { id: FAKE_DISCORD_EMOJI.shipit, name: "shipit", animated: false, available: true },
  { id: FAKE_DISCORD_EMOJI.partyparrot, name: "partyparrot", animated: false, available: true },
];

export const fakeDiscordGuildSummary = (guildId: string) => ({
  id: guildId,
  name: FAKE_DISCORD_GUILD_NAME,
  icon: FAKE_DISCORD_GUILD_ICON,
  owner_id: FAKE_DISCORD_INSTALLER.id,
  features: [],
});

export const fakeDiscordGuild = (guildId: string) => ({
  ...fakeDiscordGuildSummary(guildId),
  system_channel_id: FAKE_DISCORD_CHANNELS.general,
  rules_channel_id: null,
  description: null,
  vanity_url_code: null,
  approximate_member_count: FAKE_DISCORD_MEMBERS.length,
  approximate_presence_count: 3,
  roles: roles(guildId),
  emojis,
});

interface FakeChannelSpec {
  readonly id: string;
  readonly type: number;
  readonly name: string;
  readonly position: number;
  readonly parentId?: string;
  readonly topic?: string;
  readonly isPrivate?: boolean;
}

const CHANNEL_SPECS: ReadonlyArray<FakeChannelSpec> = [
  { id: FAKE_DISCORD_CHANNELS.textCategory, type: 4, name: "Text Channels", position: 0 },
  { id: FAKE_DISCORD_CHANNELS.communityCategory, type: 4, name: "Community", position: 1 },
  { id: FAKE_DISCORD_CHANNELS.voiceCategory, type: 4, name: "Voice Channels", position: 2 },
  ...Array.map(
    [
      { id: FAKE_DISCORD_CHANNELS.general, type: 0, name: "general", topic: "Say hello" },
      { id: FAKE_DISCORD_CHANNELS.engineering, type: 0, name: "engineering", topic: "Shipping" },
      { id: FAKE_DISCORD_CHANNELS.announcements, type: 5, name: "announcements" },
      { id: FAKE_DISCORD_CHANNELS.leads, type: 0, name: "leads", isPrivate: true },
      { id: FAKE_DISCORD_CHANNELS.deploys, type: 0, name: "deploys" },
    ],
    (channel, position) => ({
      ...channel,
      position,
      parentId: FAKE_DISCORD_CHANNELS.textCategory,
    }),
  ),
  {
    id: FAKE_DISCORD_CHANNELS.help,
    type: 15,
    name: "help",
    position: 0,
    parentId: FAKE_DISCORD_CHANNELS.communityCategory,
    topic: "Ask for help here",
  },
  {
    id: FAKE_DISCORD_CHANNELS.bookClub,
    type: 0,
    name: "book-club",
    position: 1,
    parentId: FAKE_DISCORD_CHANNELS.communityCategory,
  },
  {
    id: FAKE_DISCORD_CHANNELS.lounge,
    type: 2,
    name: "Lounge",
    position: 0,
    parentId: FAKE_DISCORD_CHANNELS.voiceCategory,
  },
];

const privateOverwrites = (guildId: string) => [
  { id: guildId, type: 0, allow: "0", deny: VIEW_CHANNEL },
  { id: FAKE_DISCORD_ROLES.maintainers, type: 0, allow: VIEW_CHANNEL, deny: "0" },
];

const helpTags = [
  {
    id: FAKE_DISCORD_HELP_TAGS.bug,
    name: "Bug",
    moderated: false,
    emoji_id: null,
    emoji_name: "🐛",
  },
  {
    id: FAKE_DISCORD_HELP_TAGS.idea,
    name: "Idea",
    moderated: false,
    emoji_id: null,
    emoji_name: "💡",
  },
];

interface FakeDiscordChannelsOptions {
  readonly guildId: string;
  readonly lastMessageId: (channelId: string) => Option.Option<string>;
}

export const fakeDiscordChannels = ({ guildId, lastMessageId }: FakeDiscordChannelsOptions) =>
  Array.map(CHANNEL_SPECS, (spec) => ({
    id: spec.id,
    type: spec.type,
    guild_id: guildId,
    name: spec.name,
    topic: spec.topic ?? null,
    parent_id: spec.parentId ?? null,
    position: spec.position,
    nsfw: false,
    permission_overwrites: spec.isPrivate ? privateOverwrites(guildId) : [],
    last_message_id: Option.getOrNull(lastMessageId(spec.id)),
    available_tags: spec.type === 15 ? helpTags : [],
    flags: 0,
  }));

export const isFakeDiscordChannel = (channelId: string) =>
  pipe(
    Array.findFirst(CHANNEL_SPECS, ({ id }) => id === channelId),
    Option.exists(({ type }) => type !== 4),
  );
