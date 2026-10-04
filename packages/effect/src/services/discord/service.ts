import type {
  DiscordArchivedThreadsOptions,
  DiscordCreateMessageOptions,
  DiscordExchangeInstallCodeOptions,
  DiscordInstallUrlOptions,
  DiscordLinkButton,
  DiscordMessageOptions,
  DiscordMessagesOptions,
} from "./types";
import { makeURLSearchParams, REST, type RouteLike } from "@discordjs/rest";
import {
  type APIActionRowComponent,
  type APIButtonComponentWithURL,
  APIVersion,
  ButtonStyle,
  ComponentType,
  type RESTPostAPIChannelMessageJSONBody,
  Routes,
} from "discord-api-types/v10";
import { Array, Config, Effect, Option, pipe, Schema } from "effect";
import {
  type DiscordCredential,
  DiscordNotConfiguredError,
  type DiscordOperation,
} from "#errors/discord";
import { DiscordMessageSchema } from "./messageSchema";
import { exchangeInstall } from "./oauth";
import { botRequest, execute, paginate, read, rejectLongRateLimit, send } from "./request";
import {
  DiscordChannelSchema,
  DiscordCreatedMessageSchema,
  DiscordGuildSchema,
  DiscordMemberSchema,
  DiscordThreadPageSchema,
  DiscordThreadSchema,
} from "./schema";
import { DiscordTransport } from "./transport";

export const DISCORD_IMPORT_PERMISSIONS = "8";

const DEFAULT_DISCORD_API_BASE_URL = "https://discord.com/api";

const DEFAULT_DISCORD_CDN_BASE_URL = "https://cdn.discordapp.com";

const MESSAGES_PAGE_LIMIT = 100;

const ARCHIVED_THREADS_PAGE_LIMIT = 100;

const MEMBERS_PAGE_LIMIT = 1000;

const trimTrailingSlashes = (url: string) => url.replace(/\/+$/, "");

const required = <A>(value: Option.Option<A>, credential: DiscordCredential) =>
  Option.match(value, {
    onNone: () => Effect.fail(new DiscordNotConfiguredError({ credential })),
    onSome: Effect.succeed,
  });

const linkButtonRow = (
  buttons: ReadonlyArray<DiscordLinkButton>,
): APIActionRowComponent<APIButtonComponentWithURL> => ({
  type: ComponentType.ActionRow,
  components: buttons.map(({ label, url }) => ({
    type: ComponentType.Button,
    style: ButtonStyle.Link,
    label,
    url,
  })),
});

interface DiscordGetOptions<A, I> {
  readonly operation: DiscordOperation;
  readonly schema: Schema.Schema<A, I>;
  readonly route: RouteLike;
  readonly query?: Readonly<Record<string, string | number | boolean | undefined>>;
}

export class Discord extends Effect.Service<Discord>()("@reintersect/effect/services/Discord", {
  dependencies: [DiscordTransport.Default],
  scoped: Effect.gen(function* () {
    const transport = yield* DiscordTransport;
    const clientId = yield* Config.option(Config.string("DISCORD_IMPORT_CLIENT_ID"));
    const clientSecret = yield* Config.option(Config.redacted("DISCORD_IMPORT_CLIENT_SECRET"));
    const botToken = yield* Config.option(Config.redacted("DISCORD_IMPORT_BOT_TOKEN"));

    const apiBaseUrl = yield* Config.string("DISCORD_API_BASE_URL").pipe(
      Config.withDefault(DEFAULT_DISCORD_API_BASE_URL),
      Config.map(trimTrailingSlashes),
    );
    const cdnBaseUrl = yield* Config.string("DISCORD_CDN_BASE_URL").pipe(
      Config.withDefault(DEFAULT_DISCORD_CDN_BASE_URL),
      Config.map(trimTrailingSlashes),
    );

    const rest = yield* Effect.acquireRelease(
      Effect.sync(
        () =>
          new REST({
            api: apiBaseUrl,
            cdn: cdnBaseUrl,
            version: APIVersion,
            retries: 0,
            rejectOnRateLimit: rejectLongRateLimit,
            makeRequest: transport.makeRequest,
          }),
      ),
      (client) =>
        Effect.sync(() => {
          client.clearHashSweeper();
          client.clearHandlerSweeper();
        }),
    );
    const requireClientId = required(clientId, "clientId");
    const requireClientSecret = required(clientSecret, "clientSecret");
    const requireBotToken = required(botToken, "botToken");

    const botGet = <A, I>({ operation, schema, route, query }: DiscordGetOptions<A, I>) =>
      Effect.flatMap(requireBotToken, (token) =>
        read({
          operation,
          schema,
          run: (signal) =>
            rest.get(route, { ...botRequest(token, signal), query: makeURLSearchParams(query) }),
        }),
      );

    const archivedThreadsPage = Effect.fn("discord.archivedThreads")(function* (
      { channelId, visibility }: DiscordArchivedThreadsOptions,
      before: Option.Option<string>,
    ) {
      yield* Effect.annotateCurrentSpan("discord.channel_id", channelId);

      const { threads, hasMore } = yield* botGet({
        operation: "archivedThreads",
        schema: DiscordThreadPageSchema,
        route: Routes.channelThreads(channelId, visibility),
        query: { limit: ARCHIVED_THREADS_PAGE_LIMIT, before: Option.getOrUndefined(before) },
      });
      yield* Effect.annotateCurrentSpan("discord.page_size", threads.length);

      const next = pipe(
        Array.last(threads),
        Option.filter(() => hasMore),
        Option.flatMap(({ threadMetadata }) => threadMetadata),
        Option.flatMap(({ archiveTimestamp }) => archiveTimestamp),
      );

      return [threads, next] as const;
    });

    const messagesPage = Effect.fn("discord.messages")(function* (
      channelId: string,
      before: Option.Option<string>,
    ) {
      yield* Effect.annotateCurrentSpan("discord.channel_id", channelId);

      const messages = yield* botGet({
        operation: "messages",
        schema: Schema.Array(DiscordMessageSchema),
        route: Routes.channelMessages(channelId),
        query: { limit: MESSAGES_PAGE_LIMIT, before: Option.getOrUndefined(before) },
      });
      yield* Effect.annotateCurrentSpan("discord.page_size", messages.length);

      return [messages, Option.map(Array.last(messages), ({ id }) => id)] as const;
    });

    const membersPage = Effect.fn("discord.members")(function* (
      guildId: string,
      after: Option.Option<string>,
    ) {
      yield* Effect.annotateCurrentSpan("discord.guild_id", guildId);

      const members = yield* botGet({
        operation: "members",
        schema: Schema.Array(DiscordMemberSchema),
        route: Routes.guildMembers(guildId),
        query: { limit: MEMBERS_PAGE_LIMIT, after: Option.getOrUndefined(after) },
      });
      yield* Effect.annotateCurrentSpan("discord.page_size", members.length);

      const next = pipe(
        Array.last(members),
        Option.filter(() => members.length === MEMBERS_PAGE_LIMIT),
        Option.map(({ user }) => user.id),
      );

      return [members, next] as const;
    });

    return {
      cdnBaseUrl,
      installUrl: Effect.fn("discord.installUrl")(function* ({
        state,
        redirectUri,
      }: DiscordInstallUrlOptions) {
        const id = yield* requireClientId;

        const query = new URLSearchParams({
          client_id: id,
          scope: "bot identify",
          permissions: DISCORD_IMPORT_PERMISSIONS,
          response_type: "code",
          redirect_uri: redirectUri,
          state,
          integration_type: "0",
        });

        return `${new URL("/oauth2/authorize", apiBaseUrl)}?${query}`;
      }),
      exchangeInstallCode: Effect.fn("discord.exchangeInstallCode")(function* ({
        code,
        redirectUri,
      }: DiscordExchangeInstallCodeOptions) {
        const id = yield* requireClientId;
        const secret = yield* requireClientSecret;

        const install = yield* exchangeInstall({
          rest,
          clientId: id,
          clientSecret: secret,
          code,
          redirectUri,
        });
        yield* Effect.annotateCurrentSpan("discord.guild_id", install.guild.id);

        return install;
      }),
      guild: Effect.fn("discord.guild")(function* (guildId: string) {
        yield* Effect.annotateCurrentSpan("discord.guild_id", guildId);

        return yield* botGet({
          operation: "guild",
          schema: DiscordGuildSchema,
          route: Routes.guild(guildId),
          query: { with_counts: true },
        });
      }),
      guildChannels: Effect.fn("discord.guildChannels")(function* (guildId: string) {
        yield* Effect.annotateCurrentSpan("discord.guild_id", guildId);

        const channels = yield* botGet({
          operation: "guildChannels",
          schema: Schema.Array(DiscordChannelSchema),
          route: Routes.guildChannels(guildId),
        });
        yield* Effect.annotateCurrentSpan("discord.count", channels.length);

        return channels;
      }),
      activeThreads: Effect.fn("discord.activeThreads")(function* (guildId: string) {
        yield* Effect.annotateCurrentSpan("discord.guild_id", guildId);

        const { threads } = yield* botGet({
          operation: "activeThreads",
          schema: Schema.Struct({ threads: Schema.Array(DiscordThreadSchema) }),
          route: Routes.guildActiveThreads(guildId),
        });
        yield* Effect.annotateCurrentSpan("discord.count", threads.length);

        return threads;
      }),
      archivedThreads: (options: DiscordArchivedThreadsOptions) =>
        paginate(Option.none<string>(), (before) => archivedThreadsPage(options, before)),
      messages: ({ channelId, before }: DiscordMessagesOptions) =>
        paginate(Option.fromNullable(before), (cursor) => messagesPage(channelId, cursor)),
      message: Effect.fn("discord.message")(function* ({
        channelId,
        messageId,
      }: DiscordMessageOptions) {
        yield* Effect.annotateCurrentSpan("discord.channel_id", channelId);

        return yield* botGet({
          operation: "message",
          schema: DiscordMessageSchema,
          route: Routes.channelMessage(channelId, messageId),
        });
      }),
      members: (guildId: string) =>
        paginate(Option.none<string>(), (after) => membersPage(guildId, after)),
      createMessage: Effect.fn("discord.createMessage")(function* ({
        channelId,
        content,
        components = [],
      }: DiscordCreateMessageOptions) {
        const token = yield* requireBotToken;

        yield* Effect.annotateCurrentSpan("discord.channel_id", channelId);

        const body = {
          content,
          components: Array.isNonEmptyReadonlyArray(components) ? [linkButtonRow(components)] : [],
        } satisfies RESTPostAPIChannelMessageJSONBody;

        return yield* send({
          operation: "createMessage",
          schema: DiscordCreatedMessageSchema,
          run: (signal) =>
            rest.post(Routes.channelMessages(channelId), { ...botRequest(token, signal), body }),
        });
      }),
      leaveGuild: Effect.fn("discord.leaveGuild")(function* (guildId: string) {
        const token = yield* requireBotToken;

        yield* Effect.annotateCurrentSpan("discord.guild_id", guildId);

        yield* execute({
          operation: "leaveGuild",
          run: (signal) => rest.delete(Routes.userGuild(guildId), botRequest(token, signal)),
        });
      }),
    };
  }),
}) {}
