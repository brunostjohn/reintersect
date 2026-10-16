import type { DiscordCachedChannel } from "#connect/discord/gateway/types";
import { DiscordApi } from "@reintersect/effect/services";
import { Array, Option, Struct } from "effect";
import { describe, expect, it } from "vitest";
import { routeDiscordDispatch } from "#connect/discord/gateway/route";

const { GatewayDispatchEvents: Events, ChannelType, ChannelFlags, MessageType } = DiscordApi;

const SELF = { botUserId: "900", applicationId: "901" };

const GUILD_ID = "100";

const SEQUENCE = 7;

const EDITED_AT = "2026-10-04T12:00:00.000000+00:00";

const channel = (overrides: Partial<DiscordCachedChannel>): DiscordCachedChannel => ({
  id: "200",
  guildId: GUILD_ID,
  type: ChannelType.GuildText,
  name: Option.some("launch"),
  parentId: Option.none(),
  flags: 0,
  overwrites: [],
  ...overrides,
});

const TEXT = channel({});

const FORUM = channel({ id: "210", type: ChannelType.GuildForum, name: Option.some("ideas") });

const THREAD = channel({
  id: "300",
  type: ChannelType.PublicThread,
  name: Option.some("Ship it"),
  parentId: Option.some(TEXT.id),
});

const FORUM_POST = channel({
  id: "310",
  type: ChannelType.PublicThread,
  name: Option.some("An idea"),
  parentId: Option.some(FORUM.id),
});

const PRIVATE_THREAD = channel({
  id: "320",
  type: ChannelType.PrivateThread,
  parentId: Option.some(TEXT.id),
});

const message = (overrides: Record<string, unknown> = {}) => ({
  id: "400",
  channel_id: TEXT.id,
  guild_id: GUILD_ID,
  type: MessageType.Default,
  content: "Can we ship?",
  author: { id: "500", username: "grace" },
  ...overrides,
});

const threadPayload = (overrides: Record<string, unknown> = {}) => ({
  id: THREAD.id,
  guild_id: GUILD_ID,
  parent_id: TEXT.id,
  type: ChannelType.PublicThread,
  name: "Ship it",
  ...overrides,
});

const reaction = (overrides: Record<string, unknown> = {}) => ({
  user_id: "500",
  channel_id: TEXT.id,
  message_id: "400",
  guild_id: GUILD_ID,
  emoji: { id: null, name: "👍" },
  ...overrides,
});

interface RouteOptions {
  readonly t: string;
  readonly d: unknown;
  readonly in?: Option.Option<DiscordCachedChannel>;
  readonly s?: number;
}

const route = ({ t, d, in: place = Option.some(TEXT), s = SEQUENCE }: RouteOptions) =>
  routeDiscordDispatch({ dispatch: { t, s, d }, self: SELF, channel: place });

const eventIds = (options: RouteOptions) => Array.map(route(options), ({ eventId }) => eventId);

describe("message creates", () => {
  it("routes a top-level message as a post rooted at itself", () => {
    const d = message();

    expect(route({ t: Events.MessageCreate, d })).toStrictEqual([
      {
        eventId: "d:create:400",
        channelId: TEXT.id,
        route: { op: "insert", objectKind: "post", sourceRowId: "400", sourceRootId: "400" },
        payload: { type: "discord_dispatch", t: Events.MessageCreate, guild_id: GUILD_ID, d },
      },
    ]);
  });

  it("routes an inline reply like any other top-level message", () => {
    const d = message({
      type: MessageType.Reply,
      message_reference: { message_id: "399", channel_id: TEXT.id },
    });

    expect(route({ t: Events.MessageCreate, d })).toMatchObject([
      {
        eventId: "d:create:400",
        route: { op: "insert", objectKind: "post", sourceRowId: "400", sourceRootId: "400" },
        payload: { d: { message_reference: { message_id: "399" } } },
      },
    ]);
  });

  it("routes a thread message to the connected parent as a reply rooted at the thread", () => {
    const d = message({ channel_id: THREAD.id });

    expect(route({ t: Events.MessageCreate, d, in: Option.some(THREAD) })).toStrictEqual([
      {
        eventId: "d:create:400",
        channelId: TEXT.id,
        route: { op: "insert", objectKind: "reply", sourceRowId: "400", sourceRootId: THREAD.id },
        payload: { type: "discord_dispatch", t: Events.MessageCreate, guild_id: GUILD_ID, d },
      },
    ]);
  });

  it("routes a forum post's starter message as a post in the forum", () => {
    const d = message({ id: FORUM_POST.id, channel_id: FORUM_POST.id });

    expect(route({ t: Events.MessageCreate, d, in: Option.some(FORUM_POST) })).toMatchObject([
      {
        eventId: `d:create:${FORUM_POST.id}`,
        channelId: FORUM.id,
        route: {
          op: "insert",
          objectKind: "post",
          sourceRowId: FORUM_POST.id,
          sourceRootId: FORUM_POST.id,
        },
      },
    ]);
  });

  it("takes the guild from the cached channel when the payload carries none", () => {
    const d = Struct.omit(message(), "guild_id");

    expect(route({ t: Events.MessageCreate, d })).toMatchObject([
      { payload: { guild_id: GUILD_ID } },
    ]);
  });

  it.each([
    ["our bot", { author: { id: SELF.botUserId, bot: true } }],
    ["our application", { application_id: SELF.applicationId }],
    [
      "our webhook",
      {
        author: { id: "777", bot: true },
        webhook_id: "777",
        application_id: SELF.applicationId,
      },
    ],
    ["another bot", { author: { id: "600", bot: true } }],
    ["another webhook", { author: { id: "601" }, webhook_id: "601" }],
    ["a message without an author", { author: undefined }],
    ["a thread created notice", { type: MessageType.ThreadCreated }],
    ["a thread starter stub", { type: MessageType.ThreadStarterMessage }],
    ["a member join", { type: MessageType.UserJoin }],
    ["a boost", { type: MessageType.GuildBoost }],
    ["a pin notice", { type: MessageType.ChannelPinnedMessage }],
    ["an app command reply", { type: MessageType.ChatInputCommand }],
  ])("drops %s", (_, overrides) => {
    expect(route({ t: Events.MessageCreate, d: message(overrides) })).toStrictEqual([]);
  });

  it.each([
    ["a private thread", Option.some(PRIVATE_THREAD)],
    ["an obfuscated channel", Option.some(channel({ flags: ChannelFlags.ChannelObfuscated }))],
    ["a thread without a parent", Option.some(channel({ ...THREAD, parentId: Option.none() }))],
    ["a channel the cache cannot resolve", Option.none<DiscordCachedChannel>()],
  ])("drops a message in %s", (_, place) => {
    expect(route({ t: Events.MessageCreate, d: message(), in: place })).toStrictEqual([]);
  });

  it.each([
    ["a missing payload", undefined],
    ["a payload that is not an object", "MESSAGE_CREATE"],
    ["a payload without ids", { content: "Can we ship?" }],
  ])("drops %s", (_, d) => {
    expect(route({ t: Events.MessageCreate, d })).toStrictEqual([]);
  });
});

describe("message updates", () => {
  it("routes an edit with the edit time in its id", () => {
    const d = message({ edited_timestamp: EDITED_AT, content: "Ship?" });

    expect(route({ t: Events.MessageUpdate, d })).toStrictEqual([
      {
        eventId: `d:update:400:${EDITED_AT}`,
        channelId: TEXT.id,
        route: { op: "update", objectKind: "post", sourceRowId: "400", sourceRootId: "400" },
        payload: { type: "discord_dispatch", t: Events.MessageUpdate, guild_id: GUILD_ID, d },
      },
    ]);
  });

  it("routes an edit in a thread as a reply", () => {
    const d = message({ channel_id: THREAD.id, edited_timestamp: EDITED_AT });

    expect(route({ t: Events.MessageUpdate, d, in: Option.some(THREAD) })).toMatchObject([
      {
        channelId: TEXT.id,
        route: { op: "update", objectKind: "reply", sourceRowId: "400", sourceRootId: THREAD.id },
      },
    ]);
  });

  it("routes partial embed refreshes without an author or edit time", () => {
    const d = { id: "400", channel_id: TEXT.id, embeds: [{ type: "gifv" }] };

    expect(route({ t: Events.MessageUpdate, d })).toMatchObject([
      {
        eventId: `d:refresh:400:${SEQUENCE}`,
        route: { op: "update", sourceRowId: "400" },
      },
    ]);
    expect(eventIds({ t: Events.MessageUpdate, d, s: SEQUENCE + 1 })).toEqual([
      `d:refresh:400:${SEQUENCE + 1}`,
    ]);
    expect(route({ t: Events.MessageUpdate, d, in: Option.some(PRIVATE_THREAD) })).toEqual([]);
    expect(
      route({ t: Events.MessageUpdate, d: { ...d, author: { id: "600", bot: true } } }),
    ).toEqual([]);
    expect(route({ t: Events.MessageUpdate, d: { ...d, webhook_id: "700" } })).toEqual([]);
    expect(
      route({ t: Events.MessageUpdate, d: { ...d, application_id: SELF.applicationId } }),
    ).toEqual([]);
  });

  it.each([
    ["an update that is not an edit", { edited_timestamp: null }],
    ["a partial update without an author", { author: undefined, edited_timestamp: EDITED_AT }],
    ["our own edit", { application_id: SELF.applicationId, edited_timestamp: EDITED_AT }],
    ["another bot's edit", { author: { id: "600", bot: true }, edited_timestamp: EDITED_AT }],
  ])("drops %s", (_, overrides) => {
    expect(route({ t: Events.MessageUpdate, d: message(overrides) })).toStrictEqual([]);
  });
});

describe("message deletes", () => {
  it("routes a delete with a minimal payload", () => {
    const d = { id: "400", channel_id: TEXT.id, guild_id: GUILD_ID };

    expect(route({ t: Events.MessageDelete, d })).toStrictEqual([
      {
        eventId: "d:delete:400",
        channelId: TEXT.id,
        route: { op: "delete", objectKind: "post", sourceRowId: "400", sourceRootId: "400" },
        payload: { type: "discord_dispatch", t: Events.MessageDelete, guild_id: GUILD_ID, d },
      },
    ]);
  });

  it("routes a delete in a thread as a reply rooted at the thread", () => {
    const d = { id: "400", channel_id: THREAD.id, guild_id: GUILD_ID };

    expect(route({ t: Events.MessageDelete, d, in: Option.some(THREAD) })).toMatchObject([
      {
        channelId: TEXT.id,
        route: { op: "delete", objectKind: "reply", sourceRowId: "400", sourceRootId: THREAD.id },
      },
    ]);
  });

  it("splits a bulk delete into one delete per message", () => {
    const d = { ids: ["400", "401"], channel_id: TEXT.id, guild_id: GUILD_ID };

    expect(route({ t: Events.MessageDeleteBulk, d })).toStrictEqual(
      Array.map(d.ids, (id) => ({
        eventId: `d:delete:${id}`,
        channelId: TEXT.id,
        route: { op: "delete", objectKind: "post", sourceRowId: id, sourceRootId: id },
        payload: {
          type: "discord_dispatch",
          t: Events.MessageDelete,
          guild_id: GUILD_ID,
          d: { id, channel_id: TEXT.id, guild_id: GUILD_ID },
        },
      })),
    );
  });

  it("drops deletes in channels that are never mirrored", () => {
    const d = { id: "400", channel_id: PRIVATE_THREAD.id, guild_id: GUILD_ID };
    const bulk = { ids: ["400"], channel_id: PRIVATE_THREAD.id, guild_id: GUILD_ID };

    expect(route({ t: Events.MessageDelete, d, in: Option.some(PRIVATE_THREAD) })).toStrictEqual(
      [],
    );
    expect(route({ t: Events.MessageDeleteBulk, d: bulk, in: Option.none() })).toStrictEqual([]);
  });
});

describe("reactions", () => {
  it("routes an added reaction as an update of the message", () => {
    const d = reaction();

    expect(route({ t: Events.MessageReactionAdd, d })).toStrictEqual([
      {
        eventId: `d:react:400:500:👍:add:${SEQUENCE}`,
        channelId: TEXT.id,
        route: { op: "update", objectKind: "post", sourceRowId: "400", sourceRootId: "400" },
        payload: { type: "discord_dispatch", t: Events.MessageReactionAdd, guild_id: GUILD_ID, d },
      },
    ]);
  });

  it("keys a custom emoji by its id and a removal by its direction", () => {
    const d = reaction({ emoji: { id: "800", name: "shipit" } });

    expect(eventIds({ t: Events.MessageReactionAdd, d })).toStrictEqual([
      `d:react:400:500:800:add:${SEQUENCE}`,
    ]);
    expect(eventIds({ t: Events.MessageReactionRemove, d })).toStrictEqual([
      `d:react:400:500:800:remove:${SEQUENCE}`,
    ]);
  });

  it("keeps a repeated reaction distinct through the gateway sequence", () => {
    const d = reaction();

    expect(eventIds({ t: Events.MessageReactionAdd, d, s: 8 })).not.toStrictEqual(
      eventIds({ t: Events.MessageReactionAdd, d, s: 12 }),
    );
  });

  it("routes clearing every reaction and clearing one emoji", () => {
    const cleared = { channel_id: TEXT.id, message_id: "400", guild_id: GUILD_ID };
    const emojiCleared = { ...cleared, emoji: { id: null, name: "👍" } };

    expect(eventIds({ t: Events.MessageReactionRemoveAll, d: cleared })).toStrictEqual([
      `d:react:400:all:all:remove:${SEQUENCE}`,
    ]);
    expect(eventIds({ t: Events.MessageReactionRemoveEmoji, d: emojiCleared })).toStrictEqual([
      `d:react:400:all:👍:remove:${SEQUENCE}`,
    ]);
  });

  it("routes a reaction in a thread to the connected parent", () => {
    const d = reaction({ channel_id: THREAD.id });

    expect(route({ t: Events.MessageReactionAdd, d, in: Option.some(THREAD) })).toMatchObject([
      {
        channelId: TEXT.id,
        route: { op: "update", objectKind: "post", sourceRowId: "400", sourceRootId: "400" },
      },
    ]);
  });

  it("drops our own reactions and reactions in channels that are never mirrored", () => {
    const own = reaction({ user_id: SELF.botUserId });

    expect(route({ t: Events.MessageReactionAdd, d: own })).toStrictEqual([]);
    expect(route({ t: Events.MessageReactionRemove, d: own })).toStrictEqual([]);
    expect(
      route({ t: Events.MessageReactionAdd, d: reaction(), in: Option.some(PRIVATE_THREAD) }),
    ).toStrictEqual([]);
    expect(route({ t: Events.MessageReactionAdd, d: reaction(), in: Option.none() })).toStrictEqual(
      [],
    );
  });
});

describe("threads", () => {
  it.each([
    ["a forum post", { id: FORUM_POST.id, parent_id: FORUM.id, name: "An idea" }, FORUM.id],
    ["a standalone thread", { id: "330", name: "Side quest" }, TEXT.id],
    ["a thread on a message", { id: "400" }, TEXT.id],
  ])("routes %s as an update of its own root", (_, overrides, parentId) => {
    const d = threadPayload({ newly_created: true, ...overrides });

    expect(route({ t: Events.ThreadCreate, d, in: Option.none() })).toStrictEqual([
      {
        eventId: `d:thread_create:${d.id}`,
        channelId: parentId,
        route: { op: "update", objectKind: "post", sourceRowId: d.id, sourceRootId: d.id },
        payload: { type: "discord_dispatch", t: Events.ThreadCreate, guild_id: GUILD_ID, d },
      },
    ]);
  });

  it.each([
    ["our bot", SELF.botUserId],
    ["our application", SELF.applicationId],
  ])("drops a thread that %s started", (_, ownerId) => {
    const d = threadPayload({ newly_created: true, owner_id: ownerId });

    expect(route({ t: Events.ThreadCreate, d })).toStrictEqual([]);
  });

  it("keeps a rename of a thread our bot started", () => {
    const d = threadPayload({ owner_id: SELF.botUserId, name: "Renamed by a person" });

    expect(route({ t: Events.ThreadUpdate, d, in: Option.some(THREAD) })).toHaveLength(1);
  });

  it("routes an announcement thread", () => {
    const d = threadPayload({ type: ChannelType.AnnouncementThread });

    expect(eventIds({ t: Events.ThreadCreate, d })).toStrictEqual([`d:thread_create:${THREAD.id}`]);
  });

  it.each([
    ["a private thread", { type: ChannelType.PrivateThread }],
    ["a thread without a parent", { parent_id: null }],
    ["a thread without a guild", { guild_id: undefined }],
    ["an obfuscated thread", { flags: ChannelFlags.ChannelObfuscated }],
  ])("drops %s", (_, overrides) => {
    const d = threadPayload(overrides);

    expect(route({ t: Events.ThreadCreate, d })).toStrictEqual([]);
    expect(route({ t: Events.ThreadUpdate, d, in: Option.none() })).toStrictEqual([]);
    expect(route({ t: Events.ThreadDelete, d })).toStrictEqual([]);
  });

  it("routes a rename with the name and the sequence in its id", () => {
    const d = threadPayload({ name: "Ship it now" });

    const [renamed] = route({ t: Events.ThreadUpdate, d, in: Option.some(THREAD) });

    expect(renamed).toMatchObject({
      channelId: TEXT.id,
      route: { op: "update", objectKind: "post", sourceRowId: THREAD.id, sourceRootId: THREAD.id },
      payload: { type: "discord_dispatch", t: Events.ThreadUpdate, guild_id: GUILD_ID, d },
    });
    expect(renamed?.eventId).toMatch(
      new RegExp(`^d:thread_update:${THREAD.id}:[0-9a-f]{16}:${SEQUENCE}$`),
    );
  });

  it("tells renames apart by name and by sequence", () => {
    const first = { t: Events.ThreadUpdate, d: threadPayload({ name: "One" }), in: Option.none() };
    const second = { ...first, d: threadPayload({ name: "Two" }) };

    expect(eventIds(first)).toStrictEqual(eventIds(first));
    expect(eventIds(first)).not.toStrictEqual(eventIds(second));
    expect(eventIds(first)).not.toStrictEqual(eventIds({ ...first, s: SEQUENCE + 1 }));
  });

  it("drops a thread update that keeps the cached name", () => {
    const archived = threadPayload({ thread_metadata: { archived: true } });

    expect(route({ t: Events.ThreadUpdate, d: archived, in: Option.some(THREAD) })).toStrictEqual(
      [],
    );
    expect(
      route({ t: Events.ThreadUpdate, d: threadPayload({ name: null }), in: Option.none() }),
    ).toStrictEqual([]);
  });

  it("routes a thread delete from its minimal payload", () => {
    const d = {
      id: THREAD.id,
      guild_id: GUILD_ID,
      parent_id: TEXT.id,
      type: ChannelType.PublicThread,
    };

    expect(route({ t: Events.ThreadDelete, d, in: Option.some(THREAD) })).toStrictEqual([
      {
        eventId: `d:thread_delete:${THREAD.id}`,
        channelId: TEXT.id,
        route: {
          op: "delete",
          objectKind: "post",
          sourceRowId: THREAD.id,
          sourceRootId: THREAD.id,
        },
        payload: { type: "discord_dispatch", t: Events.ThreadDelete, guild_id: GUILD_ID, d },
      },
    ]);
  });
});

describe("everything else", () => {
  it.each([
    Events.Ready,
    Events.Resumed,
    Events.GuildCreate,
    Events.GuildDelete,
    Events.ChannelUpdate,
    Events.ChannelDelete,
    Events.GuildMemberAdd,
    Events.GuildRoleUpdate,
    Events.WebhooksUpdate,
    Events.TypingStart,
  ])("does not route %s", (t) => {
    expect(route({ t, d: message() })).toStrictEqual([]);
  });
});
