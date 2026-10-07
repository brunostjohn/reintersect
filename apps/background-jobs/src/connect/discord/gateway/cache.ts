import type { DiscordGatewayDispatch } from "@reintersect/effect/services";
import type {
  DiscordCachedChannel,
  DiscordCachedGuild,
  DiscordCachedOverwrite,
  DiscordCachedRole,
} from "#connect/discord/gateway/types";
import { DiscordApi, DiscordConnect } from "@reintersect/effect/services";
import { Array, Effect, HashMap, Match, Option, pipe, Ref, Schema } from "effect";
import {
  GatewayChannelSchema,
  GatewayGuildSchema,
  GatewayRoleChangeSchema,
  GatewayThreadListSyncSchema,
} from "#connect/discord/gateway/schema";

type GatewayChannel = Schema.Schema.Type<typeof GatewayChannelSchema>;

interface CachedGuildFacts {
  readonly ownerId: Option.Option<string>;
  readonly roles: ReadonlyArray<DiscordCachedRole>;
}

interface CacheState {
  readonly guilds: HashMap.HashMap<string, CachedGuildFacts>;
  readonly channels: HashMap.HashMap<string, DiscordCachedChannel>;
}

interface GuildFill extends CachedGuildFacts {
  readonly id: string;
  readonly channels: ReadonlyArray<DiscordCachedChannel>;
}

export interface CachedChannelKey {
  readonly guildId: string;
  readonly channelId: string;
}

const { GatewayDispatchEvents: Events } = DiscordApi;

const EMPTY_CACHE: CacheState = { guilds: HashMap.empty(), channels: HashMap.empty() };

const decodeGuild = Schema.decodeUnknownOption(GatewayGuildSchema);

const decodeChannel = Schema.decodeUnknownOption(GatewayChannelSchema);

const decodeRoleChange = Schema.decodeUnknownOption(GatewayRoleChangeSchema);

const decodeThreadListSync = Schema.decodeUnknownOption(GatewayThreadListSyncSchema);

const cachedChannel = (
  { id, guildId, type, name, parentId, flags, overwrites }: GatewayChannel,
  fallbackGuildId: Option.Option<string>,
) =>
  Option.map(
    Option.orElse(guildId, () => fallbackGuildId),
    (resolved): DiscordCachedChannel => ({
      id,
      guildId: resolved,
      type,
      name,
      parentId,
      flags,
      overwrites,
    }),
  );

interface RestChannelOptions {
  readonly guildId: string;
  readonly fetched: Pick<DiscordCachedChannel, "id" | "type" | "name" | "parentId" | "flags">;
  readonly overwrites: ReadonlyArray<DiscordCachedOverwrite>;
}

const restChannel = ({
  guildId,
  fetched: { id, type, name, parentId, flags },
  overwrites,
}: RestChannelOptions): DiscordCachedChannel => ({
  id,
  guildId,
  type,
  name,
  parentId,
  flags,
  overwrites: Array.map(overwrites, ({ id: target, type: kind, allow, deny }) => ({
    id: target,
    type: kind,
    allow,
    deny,
  })),
});

const putChannels = (state: CacheState, channels: ReadonlyArray<DiscordCachedChannel>) => ({
  ...state,
  channels: Array.reduce(channels, state.channels, (known, channel) =>
    HashMap.set(known, channel.id, channel),
  ),
});

const dropGuild = (state: CacheState, guildId: string): CacheState => ({
  guilds: HashMap.remove(state.guilds, guildId),
  channels: HashMap.filter(state.channels, (channel) => channel.guildId !== guildId),
});

const fillGuild = (state: CacheState, { id, channels, ...facts }: GuildFill) =>
  putChannels({ ...dropGuild(state, id), guilds: HashMap.set(state.guilds, id, facts) }, channels);

const changeRoles = (
  state: CacheState,
  guildId: string,
  change: (roles: ReadonlyArray<DiscordCachedRole>) => ReadonlyArray<DiscordCachedRole>,
): CacheState => ({
  ...state,
  guilds: HashMap.modify(state.guilds, guildId, (facts) => ({
    ...facts,
    roles: change(facts.roles),
  })),
});

const applyDispatch = (state: CacheState, { t, d }: DiscordGatewayDispatch) =>
  Match.value(t).pipe(
    Match.withReturnType<CacheState>(),
    Match.when(Events.GuildCreate, () =>
      pipe(
        decodeGuild(d),
        Option.filter(({ unavailable }) => !unavailable),
        Option.match({
          onNone: () => state,
          onSome: ({ id, ownerId, roles, channels, threads }) =>
            fillGuild(state, {
              id,
              ownerId,
              roles,
              channels: Array.filterMap([...channels, ...threads], (channel) =>
                cachedChannel(channel, Option.some(id)),
              ),
            }),
        }),
      ),
    ),
    Match.when(Events.GuildUpdate, () =>
      Option.match(decodeGuild(d), {
        onNone: () => state,
        onSome: ({ id, ownerId, roles }) => ({
          ...state,
          guilds: HashMap.modify(state.guilds, id, () => ({ ownerId, roles })),
        }),
      }),
    ),
    Match.when(Events.GuildDelete, () =>
      pipe(
        decodeGuild(d),
        Option.filter(({ unavailable }) => !unavailable),
        Option.match({ onNone: () => state, onSome: ({ id }) => dropGuild(state, id) }),
      ),
    ),
    Match.whenOr(
      Events.ChannelCreate,
      Events.ChannelUpdate,
      Events.ThreadCreate,
      Events.ThreadUpdate,
      () =>
        pipe(
          decodeChannel(d),
          Option.flatMap((channel) => cachedChannel(channel, Option.none())),
          Option.match({
            onNone: () => state,
            onSome: (channel) => putChannels(state, [channel]),
          }),
        ),
    ),
    Match.whenOr(Events.ChannelDelete, Events.ThreadDelete, () =>
      Option.match(decodeChannel(d), {
        onNone: () => state,
        onSome: ({ id }) => ({ ...state, channels: HashMap.remove(state.channels, id) }),
      }),
    ),
    Match.when(Events.ThreadListSync, () =>
      Option.match(decodeThreadListSync(d), {
        onNone: () => state,
        onSome: ({ guildId, threads }) =>
          putChannels(
            state,
            Array.filterMap(threads, (thread) => cachedChannel(thread, Option.some(guildId))),
          ),
      }),
    ),
    Match.whenOr(Events.GuildRoleCreate, Events.GuildRoleUpdate, () =>
      pipe(
        decodeRoleChange(d),
        Option.flatMap(({ guildId, role }) =>
          Option.map(role, (changed) => ({ guildId, changed })),
        ),
        Option.match({
          onNone: () => state,
          onSome: ({ guildId, changed }) =>
            changeRoles(state, guildId, (roles) =>
              Array.append(
                Array.filter(roles, ({ id }) => id !== changed.id),
                changed,
              ),
            ),
        }),
      ),
    ),
    Match.when(Events.GuildRoleDelete, () =>
      pipe(
        decodeRoleChange(d),
        Option.flatMap(({ guildId, roleId }) =>
          Option.map(roleId, (removed) => ({ guildId, removed })),
        ),
        Option.match({
          onNone: () => state,
          onSome: ({ guildId, removed }) =>
            changeRoles(state, guildId, (roles) => Array.filter(roles, ({ id }) => id !== removed)),
        }),
      ),
    ),
    Match.orElse(() => state),
  );

export class DiscordGuildCache extends Effect.Service<DiscordGuildCache>()(
  "@reintersect/background-jobs/connect/DiscordGuildCache",
  {
    effect: Effect.gen(function* () {
      const discord = yield* DiscordConnect;
      const state = yield* Ref.make(EMPTY_CACHE);

      const cached = (channelId: string) =>
        Effect.map(Ref.get(state), ({ channels }) => HashMap.get(channels, channelId));

      const hydrate = Effect.fn("connect.discord.gateway.cache.hydrate")(function* (
        guildId: string,
      ) {
        yield* Effect.annotateCurrentSpan("discord.guild_id", guildId);

        const [guild, channels, threads] = yield* Effect.all(
          [
            discord.guild(guildId),
            discord.guildChannels(guildId),
            discord.guildActiveThreads(guildId),
          ],
          { concurrency: "unbounded" },
        );

        yield* Ref.update(state, (current) =>
          fillGuild(current, {
            id: guildId,
            ownerId: guild.ownerId,
            roles: Array.map(guild.roles, ({ id, permissions }) => ({ id, permissions })),
            channels: [
              ...Array.map(channels, ({ permissionOverwrites, ...fetched }) =>
                restChannel({ guildId, fetched, overwrites: permissionOverwrites }),
              ),
              ...Array.map(threads, (fetched) => restChannel({ guildId, fetched, overwrites: [] })),
            ],
          }),
        );
      });

      const ensureGuild = (guildId: string) =>
        Effect.flatMap(Ref.get(state), ({ guilds }) =>
          Effect.when(hydrate(guildId), () => !HashMap.has(guilds, guildId)),
        );

      const fetchChannel = Effect.fn("connect.discord.gateway.cache.fetchChannel")(function* ({
        guildId,
        channelId,
      }: CachedChannelKey) {
        const { permissionOverwrites, ...fetched } = yield* discord.channel(channelId);
        const channel = restChannel({ guildId, fetched, overwrites: permissionOverwrites });

        yield* Ref.update(state, (current) => putChannels(current, [channel]));

        return channel;
      });

      const channel = Effect.fn("connect.discord.gateway.cache.channel")(
        function* (key: CachedChannelKey) {
          const known = yield* cached(key.channelId);

          if (Option.isSome(known)) return known;

          yield* ensureGuild(key.guildId);

          const hydrated = yield* cached(key.channelId);

          if (Option.isSome(hydrated)) return hydrated;

          return Option.some(yield* fetchChannel(key));
        },
        (effect, { guildId, channelId }) =>
          Effect.catchAll(effect, (error) =>
            Effect.logWarning("Could not resolve a Discord channel", {
              guildId,
              channelId,
              error,
            }).pipe(Effect.as(Option.none<DiscordCachedChannel>())),
          ),
      );

      const guild = Effect.fn("connect.discord.gateway.cache.guild")(
        function* (guildId: string) {
          yield* ensureGuild(guildId);

          const { guilds, channels } = yield* Ref.get(state);

          return Option.map(
            HashMap.get(guilds, guildId),
            (facts): DiscordCachedGuild => ({
              id: guildId,
              ...facts,
              channels: Array.filter(
                HashMap.toValues(channels),
                (known) => known.guildId === guildId,
              ),
            }),
          );
        },
        (effect, guildId) =>
          Effect.catchAll(effect, (error) =>
            Effect.logWarning("Could not load a Discord guild", { guildId, error }).pipe(
              Effect.as(Option.none<DiscordCachedGuild>()),
            ),
          ),
      );

      return {
        apply: (dispatch: DiscordGatewayDispatch) =>
          Ref.update(state, (current) => applyDispatch(current, dispatch)),
        cached,
        channel,
        guild,
      };
    }),
  },
) {}
