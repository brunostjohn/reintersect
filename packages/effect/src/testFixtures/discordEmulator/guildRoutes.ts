import type {
  DiscordEmulatorRoute,
  DiscordEmulatorRouteHandler,
  DiscordEmulatorState,
  EmulatedDiscordMember,
} from "#testFixtures/discordEmulator/types";
import { PermissionFlagsBits } from "discord-api-types/v10";
import { Array, Either, Match, Option, Order, pipe } from "effect";
import { authenticateBot, botInChannel, botInGuild } from "#testFixtures/discordEmulator/access";
import { guildDeleteEvent } from "#testFixtures/discordEmulator/events";
import {
  DISCORD_EMULATOR_FAILURES,
  ensure,
  invalidFormBody,
  NO_CONTENT,
  ok,
} from "#testFixtures/discordEmulator/replies";
import { isAfter, snowflakeOrder } from "#testFixtures/discordEmulator/snowflake";
import { findMember, findUser, isThread, transition } from "#testFixtures/discordEmulator/state";
import {
  wireChannel,
  wireGuild,
  wireMember,
  wireRole,
  wireUser,
} from "#testFixtures/discordEmulator/wire";

const DEFAULT_GATEWAY_URL = "wss://gateway.discord.gg";

const DEFAULT_MEMBERS_PAGE = "1";

const MAX_MEMBERS_PAGE = 1000;

const CURRENT_USER = "@me";

const SESSION_START_LIMIT = {
  total: 1000,
  remaining: 999,
  reset_after: 14_400_000,
  max_concurrency: 1,
};

const byUserId = Order.mapInput(snowflakeOrder, ({ userId }: EmulatedDiscordMember) => userId);

const bearerUserId = (state: DiscordEmulatorState, accessToken: string) =>
  Either.fromOption(
    Option.map(
      Array.findFirst(state.tokens, (token) => token.accessToken === accessToken && !token.revoked),
      ({ userId }) => userId,
    ),
    () => DISCORD_EMULATOR_FAILURES.unauthorized,
  );

const gatewayBot: DiscordEmulatorRouteHandler = ({ state, request }) =>
  Either.map(authenticateBot(request), () =>
    transition(
      state,
      ok({
        url: Option.getOrElse(state.gatewayUrl, () => DEFAULT_GATEWAY_URL),
        shards: 1,
        session_start_limit: SESSION_START_LIMIT,
      }),
    ),
  );

const currentUser: DiscordEmulatorRouteHandler = ({ state, request }) =>
  Either.gen(function* () {
    const userId = yield* Match.value(request.auth.scheme).pipe(
      Match.when("Bearer", () => bearerUserId(state, request.auth.credential)),
      Match.orElse(() => Either.map(authenticateBot(request), ({ clientId }) => clientId)),
    );
    const user = yield* findUser(state, userId);

    return transition(state, ok(wireUser(user)));
  });

const getGuild: DiscordEmulatorRouteHandler = (context) =>
  Either.map(botInGuild(context), ({ guild }) => {
    const { state, request } = context;
    const members = Array.filter(state.members, ({ guildId }) => guildId === guild.id);
    const counts =
      request.query.with_counts === "true"
        ? { approximate_member_count: members.length, approximate_presence_count: 0 }
        : {};

    return transition(state, ok({ ...wireGuild(state, guild), ...counts }));
  });

const guildChannels: DiscordEmulatorRouteHandler = (context) =>
  Either.map(botInGuild(context), ({ guild }) =>
    transition(
      context.state,
      ok(
        pipe(
          context.state.channels,
          Array.filter((channel) => channel.guildId === guild.id && !isThread(channel)),
          Array.map((channel) => wireChannel(context.state, channel)),
        ),
      ),
    ),
  );

const guildRoles: DiscordEmulatorRouteHandler = (context) =>
  Either.map(botInGuild(context), ({ guild }) =>
    transition(
      context.state,
      ok(
        pipe(
          context.state.roles,
          Array.filter(({ guildId }) => guildId === guild.id),
          Array.map(wireRole),
        ),
      ),
    ),
  );

const guildMembers: DiscordEmulatorRouteHandler = (context) =>
  Either.gen(function* () {
    const { state, request } = context;
    const { guild } = yield* botInGuild(context);

    const limit = Number(request.query.limit ?? DEFAULT_MEMBERS_PAGE);
    const after = request.query.after ?? "0";

    yield* ensure(
      Number.isInteger(limit) && limit >= 1 && limit <= MAX_MEMBERS_PAGE,
      invalidFormBody("limit", "Value must be between 1 and 1000."),
    );

    return transition(
      state,
      ok(
        pipe(
          state.members,
          Array.filter(({ guildId, userId }) => guildId === guild.id && isAfter(userId, after)),
          Array.sort(byUserId),
          Array.take(limit),
          Array.map((member) => wireMember(state, member)),
        ),
      ),
    );
  });

const guildMember: DiscordEmulatorRouteHandler = (context) =>
  Either.gen(function* () {
    const { state, params } = context;
    const { app, guild } = yield* botInGuild(context);
    const member = yield* findMember(state, {
      guildId: guild.id,
      userId: params.userId === CURRENT_USER ? app.clientId : params.userId,
    });

    return transition(state, ok(wireMember(state, member)));
  });

const activeThreads: DiscordEmulatorRouteHandler = (context) =>
  Either.map(botInGuild(context), ({ guild }) => {
    const threads = pipe(
      context.state.channels,
      Array.filter(
        ({ guildId, thread }) =>
          guildId === guild.id && Option.exists(thread, ({ archived }) => !archived),
      ),
      Array.map((thread) => wireChannel(context.state, thread)),
    );

    return transition(context.state, ok({ threads, members: [] }));
  });

const getChannel: DiscordEmulatorRouteHandler = (context) =>
  Either.map(botInChannel(context, PermissionFlagsBits.ViewChannel), ({ channel }) =>
    transition(context.state, ok(wireChannel(context.state, channel))),
  );

const leaveGuild: DiscordEmulatorRouteHandler = (context) =>
  Either.map(botInGuild(context), ({ app, guild }) => ({
    state: {
      ...context.state,
      members: Array.filter(
        context.state.members,
        ({ guildId, userId }) => !(guildId === guild.id && userId === app.clientId),
      ),
    },
    value: NO_CONTENT,
    dispatches: [guildDeleteEvent(guild.id)],
  }));

export const GUILD_ROUTES: ReadonlyArray<DiscordEmulatorRoute> = [
  { method: "GET", path: "/gateway/bot", handle: gatewayBot },
  { method: "GET", path: "/users/@me", handle: currentUser },
  { method: "DELETE", path: "/users/@me/guilds/:guildId", handle: leaveGuild },
  { method: "GET", path: "/guilds/:guildId", handle: getGuild },
  { method: "GET", path: "/guilds/:guildId/channels", handle: guildChannels },
  { method: "GET", path: "/guilds/:guildId/roles", handle: guildRoles },
  { method: "GET", path: "/guilds/:guildId/members", handle: guildMembers },
  { method: "GET", path: "/guilds/:guildId/members/:userId", handle: guildMember },
  { method: "GET", path: "/guilds/:guildId/threads/active", handle: activeThreads },
  { method: "GET", path: "/channels/:channelId", handle: getChannel },
];
