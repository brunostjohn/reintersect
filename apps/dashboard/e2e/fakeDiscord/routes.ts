import type { FakeDiscordHistory } from "./history";
import { Array, Option, Schema } from "effect";
import { FAKE_DISCORD_BOTS, fakeDiscordChannels, fakeDiscordGuild } from "./guild";
import {
  activeThreads,
  findMessage,
  isKnownChannel,
  lastMessageId,
  listArchivedThreads,
  listMembers,
  listMessages,
} from "./listings";
import { snowflakeAt, wireMessage } from "./wire";

export interface FakeDiscordReply {
  readonly status: number;
  readonly body?: unknown;
}

export interface FakeDiscordPost {
  readonly channelId: string;
  readonly content: string;
  readonly buttons: ReadonlyArray<{ readonly label: string; readonly url: string }>;
}

export interface FakeDiscordState {
  readonly history: FakeDiscordHistory;
  readonly posts: FakeDiscordPost[];
  readonly leaves: string[];
  readonly departed: Set<string>;
}

export interface FakeDiscordRequest {
  readonly method: string;
  readonly path: string;
  readonly query: URLSearchParams;
  readonly body: string;
}

const discordError = (status: number, code: number, message: string): FakeDiscordReply => ({
  status,
  body: { message, code },
});

const UNKNOWN_CHANNEL = discordError(404, 10_003, "Unknown Channel");

const UNKNOWN_GUILD = discordError(404, 10_004, "Unknown Guild");

const UNKNOWN_MESSAGE = discordError(404, 10_008, "Unknown Message");

const MISSING_ACCESS = discordError(403, 50_001, "Missing Access");

const INVALID_FORM_BODY = discordError(400, 50_035, "Invalid Form Body");

export const NOT_FOUND = discordError(404, 0, "404: Not Found");

const ok = (body: unknown): FakeDiscordReply => ({ status: 200, body });

const GUILD = /^\/guilds\/(\d+)$/;

const GUILD_CHANNELS = /^\/guilds\/(\d+)\/channels$/;

const GUILD_ACTIVE_THREADS = /^\/guilds\/(\d+)\/threads\/active$/;

const GUILD_MEMBERS = /^\/guilds\/(\d+)\/members$/;

const ARCHIVED_THREADS = /^\/channels\/(\d+)\/threads\/archived\/(public|private)$/;

const CHANNEL_MESSAGE = /^\/channels\/(\d+)\/messages\/(\d+)$/;

const CHANNEL_MESSAGES = /^\/channels\/(\d+)\/messages$/;

const LEAVE_GUILD = /^\/users\/@me\/guilds\/(\d+)$/;

const LinkButtonRow = Schema.Struct({
  components: Schema.optionalWith(
    Schema.Array(Schema.Struct({ label: Schema.String, url: Schema.String })),
    { default: () => [] },
  ),
});

const decodeCreateMessage = Schema.decodeUnknownOption(
  Schema.parseJson(
    Schema.Struct({
      content: Schema.optionalWith(Schema.String, { default: () => "" }),
      components: Schema.optionalWith(Schema.Array(LinkButtonRow), { default: () => [] }),
    }),
  ),
);

const createMessage = (state: FakeDiscordState, channelId: string, body: string) =>
  Option.match(decodeCreateMessage(body), {
    onNone: () => INVALID_FORM_BODY,
    onSome: ({ content, components }) => {
      state.posts.push({
        channelId,
        content,
        buttons: Array.flatMap(components, (row) =>
          Array.map(row.components, ({ label, url }) => ({ label, url })),
        ),
      });

      return ok(
        wireMessage({
          id: snowflakeAt(Date.now(), state.posts.length),
          channelId,
          author: FAKE_DISCORD_BOTS.reintersect,
          content,
        }),
      );
    },
  });

const leaveGuild = (state: FakeDiscordState, guildId: string) => {
  if (state.departed.has(guildId)) return UNKNOWN_GUILD;

  state.departed.add(guildId);
  state.leaves.push(guildId);

  return { status: 204 };
};

const guildRoute = (state: FakeDiscordState, { method, path, query }: FakeDiscordRequest) => {
  const guildId = Option.firstSomeOf([
    Option.fromNullable(GUILD.exec(path)?.[1]),
    Option.fromNullable(GUILD_CHANNELS.exec(path)?.[1]),
    Option.fromNullable(GUILD_ACTIVE_THREADS.exec(path)?.[1]),
    Option.fromNullable(GUILD_MEMBERS.exec(path)?.[1]),
  ]);

  if (Option.isNone(guildId) || method !== "GET") return Option.none<FakeDiscordReply>();
  if (state.departed.has(guildId.value)) return Option.some(MISSING_ACCESS);
  if (GUILD.test(path)) return Option.some(ok(fakeDiscordGuild(guildId.value)));
  if (GUILD_ACTIVE_THREADS.test(path)) return Option.some(ok(activeThreads(state.history)));
  if (GUILD_MEMBERS.test(path)) return Option.some(ok(listMembers(query)));

  return Option.some(
    ok(
      fakeDiscordChannels({
        guildId: guildId.value,
        lastMessageId: lastMessageId(state.history),
      }),
    ),
  );
};

const channelRoute = (
  state: FakeDiscordState,
  { method, path, query, body }: FakeDiscordRequest,
) => {
  const archived = ARCHIVED_THREADS.exec(path);
  const single = CHANNEL_MESSAGE.exec(path);
  const messages = CHANNEL_MESSAGES.exec(path);
  const channelId = archived?.[1] ?? single?.[1] ?? messages?.[1];

  if (channelId === undefined) return NOT_FOUND;
  if (!isKnownChannel(state.history, channelId)) return UNKNOWN_CHANNEL;
  if (archived && method === "GET") {
    const visibility = archived[2] === "private" ? "private" : "public";

    return ok(listArchivedThreads({ history: state.history, channelId, query, visibility }));
  }
  if (single?.[2] && method === "GET") {
    return Option.match(findMessage(state.history, channelId, single[2]), {
      onNone: () => UNKNOWN_MESSAGE,
      onSome: ok,
    });
  }
  if (messages && method === "GET") {
    return ok(listMessages({ history: state.history, channelId, query }));
  }
  if (messages && method === "POST") return createMessage(state, channelId, body);

  return NOT_FOUND;
};

export const botRoute = (state: FakeDiscordState, request: FakeDiscordRequest) => {
  const leave = LEAVE_GUILD.exec(request.path)?.[1];

  if (leave !== undefined && request.method === "DELETE") return leaveGuild(state, leave);

  return Option.getOrElse(guildRoute(state, request), () => channelRoute(state, request));
};
