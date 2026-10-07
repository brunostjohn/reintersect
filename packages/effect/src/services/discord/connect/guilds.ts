import type { DiscordConnectClient } from "./types";
import { Routes } from "discord-api-types/v10";
import { Array, Effect, Option, pipe, Schema } from "effect";
import { paginate } from "#services/discord/request";
import {
  DiscordChannelSchema,
  DiscordGuildSchema,
  DiscordMemberSchema,
  DiscordRoleSchema,
  DiscordThreadSchema,
} from "#services/discord/schema";
import { botExecute, botRead } from "./client";
import { DiscordGatewayBotSchema, DiscordIdentitySchema } from "./schema";

const GUILD_MEMBERS_PAGE_LIMIT = 1000;

export const makeGuilds = (client: DiscordConnectClient) => {
  const currentUser = botRead(client, {
    operation: "currentUser",
    schema: DiscordIdentitySchema,
    route: Routes.user(),
  }).pipe(Effect.withSpan("discord.connect.currentUser"));

  const guildMember = Effect.fn("discord.connect.guildMember")(function* (
    guildId: string,
    userId: string,
  ) {
    yield* Effect.annotateCurrentSpan("discord.guild_id", guildId);

    return yield* botRead(client, {
      operation: "guildMember",
      schema: DiscordMemberSchema,
      route: Routes.guildMember(guildId, userId),
    });
  });

  const guildMembersPage = Effect.fn("discord.connect.guildMembers")(function* (
    guildId: string,
    after: Option.Option<string>,
  ) {
    yield* Effect.annotateCurrentSpan("discord.guild_id", guildId);

    const members = yield* botRead(client, {
      operation: "guildMembers",
      schema: Schema.Array(DiscordMemberSchema),
      route: Routes.guildMembers(guildId),
      query: { limit: GUILD_MEMBERS_PAGE_LIMIT, after: Option.getOrUndefined(after) },
    });
    yield* Effect.annotateCurrentSpan("discord.page_size", members.length);

    const next = pipe(
      Array.last(members),
      Option.filter(() => members.length === GUILD_MEMBERS_PAGE_LIMIT),
      Option.map(({ user }) => user.id),
    );

    return [members, next] as const;
  });

  return {
    currentUser,
    guildMember,
    currentMember: Effect.fn("discord.connect.currentMember")(function* (guildId: string) {
      const bot = yield* currentUser;

      return yield* guildMember(guildId, bot.id);
    }),
    guild: Effect.fn("discord.connect.guild")(function* (guildId: string) {
      yield* Effect.annotateCurrentSpan("discord.guild_id", guildId);

      return yield* botRead(client, {
        operation: "guild",
        schema: DiscordGuildSchema,
        route: Routes.guild(guildId),
        query: { with_counts: true },
      });
    }),
    guildMembers: (guildId: string) =>
      paginate(Option.none<string>(), (after) => guildMembersPage(guildId, after)),
    guildChannels: Effect.fn("discord.connect.guildChannels")(function* (guildId: string) {
      yield* Effect.annotateCurrentSpan("discord.guild_id", guildId);

      const channels = yield* botRead(client, {
        operation: "guildChannels",
        schema: Schema.Array(DiscordChannelSchema),
        route: Routes.guildChannels(guildId),
      });
      yield* Effect.annotateCurrentSpan("discord.count", channels.length);

      return channels;
    }),
    guildRoles: Effect.fn("discord.connect.guildRoles")(function* (guildId: string) {
      yield* Effect.annotateCurrentSpan("discord.guild_id", guildId);

      const roles = yield* botRead(client, {
        operation: "guildRoles",
        schema: Schema.Array(DiscordRoleSchema),
        route: Routes.guildRoles(guildId),
      });
      yield* Effect.annotateCurrentSpan("discord.count", roles.length);

      return roles;
    }),
    guildActiveThreads: Effect.fn("discord.connect.guildActiveThreads")(function* (
      guildId: string,
    ) {
      yield* Effect.annotateCurrentSpan("discord.guild_id", guildId);

      const { threads } = yield* botRead(client, {
        operation: "activeThreads",
        schema: Schema.Struct({ threads: Schema.Array(DiscordThreadSchema) }),
        route: Routes.guildActiveThreads(guildId),
      });
      yield* Effect.annotateCurrentSpan("discord.count", threads.length);

      return threads;
    }),
    gatewayBot: botRead(client, {
      operation: "gatewayBot",
      schema: DiscordGatewayBotSchema,
      route: Routes.gatewayBot(),
    }).pipe(
      Effect.map((gateway) => ({
        ...gateway,
        url: Option.getOrElse(client.gatewayUrl, () => gateway.url),
      })),
      Effect.withSpan("discord.connect.gatewayBot"),
    ),
    leaveGuild: Effect.fn("discord.connect.leaveGuild")(function* (guildId: string) {
      yield* Effect.annotateCurrentSpan("discord.guild_id", guildId);

      yield* botExecute(client, {
        operation: "leaveGuild",
        method: "delete",
        route: Routes.userGuild(guildId),
      });
    }),
  };
};
