import type {
  DiscordEmulatorApp,
  DiscordEmulatorAttempt,
  DiscordEmulatorState,
  DiscordEmulatorStore,
  EmulatedDiscordGuild,
  EmulatedDiscordMember,
  EmulatedDiscordRole,
  EmulatedDiscordUser,
} from "#testFixtures/discordEmulator/types";
import { Array, Either, Option } from "effect";
import { CONNECT_BOT_PERMISSIONS } from "#services/discord/connect/permissions";
import {
  DISCORD_EMULATOR_CONNECT_APP,
  DISCORD_EMULATOR_EVERYONE_PERMISSIONS,
} from "#testFixtures/discordEmulator/apps";
import { guildCreateEvent } from "#testFixtures/discordEmulator/events";
import { givenOrMintedId, isoNow, mintId } from "#testFixtures/discordEmulator/snowflake";
import { findGuild, findUser, transition } from "#testFixtures/discordEmulator/state";

export interface DiscordEmulatorUserSeed {
  readonly username: string;
  readonly id?: string;
  readonly globalName?: string;
  readonly avatar?: string;
  readonly bot?: boolean;
}

export interface DiscordEmulatorGuildSeed {
  readonly id?: string;
  readonly name?: string;
  readonly icon?: string;
  readonly ownerId?: string;
  readonly everyonePermissions?: bigint;
}

export interface DiscordEmulatorRoleSeed {
  readonly guildId: string;
  readonly name: string;
  readonly permissions?: bigint;
  readonly managed?: boolean;
}

export interface DiscordEmulatorMemberSeed {
  readonly guildId: string;
  readonly userId?: string;
  readonly username?: string;
  readonly globalName?: string;
  readonly nick?: string;
  readonly roleIds?: ReadonlyArray<string>;
}

export interface DiscordEmulatorBotSeed {
  readonly guildId: string;
  readonly app?: DiscordEmulatorApp;
  readonly permissions?: bigint;
}

export interface DiscordEmulatorRolePermissionsChange {
  readonly roleId: string;
  readonly permissions: bigint;
}

export const addUser = (state: DiscordEmulatorState, seed: DiscordEmulatorUserSeed) => {
  const [id, minted] = givenOrMintedId(state, seed.id);
  const user: EmulatedDiscordUser = {
    id,
    username: seed.username,
    globalName: Option.fromNullable(seed.globalName),
    avatar: Option.fromNullable(seed.avatar),
    bot: seed.bot ?? false,
  };

  return [user, { ...minted, users: Array.append(minted.users, user) }] as const;
};

const addRole = (state: DiscordEmulatorState, role: Omit<EmulatedDiscordRole, "position">) => {
  const position = Array.filter(state.roles, ({ guildId }) => guildId === role.guildId).length;
  const created = { ...role, position };

  return [created, { ...state, roles: Array.append(state.roles, created) }] as const;
};

export const addMember = (state: DiscordEmulatorState, seed: DiscordEmulatorMemberSeed) =>
  Either.gen(function* () {
    const [user, seeded] = yield* Option.match(Option.fromNullable(seed.userId), {
      onNone: () =>
        Either.right(
          addUser(state, {
            username: seed.username ?? `member-${state.sequence + 1}`,
            globalName: seed.globalName,
          }),
        ),
      onSome: (userId) => Either.map(findUser(state, userId), (found) => [found, state] as const),
    });

    const member: EmulatedDiscordMember = {
      guildId: seed.guildId,
      userId: user.id,
      nick: Option.fromNullable(seed.nick),
      roleIds: seed.roleIds ?? [],
      joinedAt: isoNow(state),
    };
    const members = Array.filter(
      seeded.members,
      ({ guildId, userId }) => !(guildId === seed.guildId && userId === user.id),
    );

    return { user, member, state: { ...seeded, members: Array.append(members, member) } };
  });

export const seedGuild =
  (seed: DiscordEmulatorGuildSeed = {}): DiscordEmulatorAttempt<EmulatedDiscordGuild> =>
  (state) =>
    Either.gen(function* () {
      const [id, minted] = givenOrMintedId(state, seed.id);
      const owner = yield* addMember(minted, {
        guildId: id,
        userId: seed.ownerId,
        username: `owner-${id}`,
      });

      const guild: EmulatedDiscordGuild = {
        id,
        name: seed.name ?? "Acme",
        icon: Option.fromNullable(seed.icon),
        ownerId: owner.user.id,
      };
      const [, seeded] = addRole(owner.state, {
        id,
        guildId: id,
        name: "@everyone",
        permissions: (seed.everyonePermissions ?? DISCORD_EMULATOR_EVERYONE_PERMISSIONS).toString(),
        managed: false,
      });

      return transition({ ...seeded, guilds: Array.append(seeded.guilds, guild) }, guild);
    });

export const seedRole =
  (seed: DiscordEmulatorRoleSeed): DiscordEmulatorAttempt<EmulatedDiscordRole> =>
  (state) =>
    Either.map(findGuild(state, seed.guildId), (guild) => {
      const [id, minted] = mintId(state);
      const [role, seeded] = addRole(minted, {
        id,
        guildId: guild.id,
        name: seed.name,
        permissions: (seed.permissions ?? 0n).toString(),
        managed: seed.managed ?? false,
      });

      return transition(seeded, role);
    });

export const seedMember =
  (seed: DiscordEmulatorMemberSeed): DiscordEmulatorAttempt<EmulatedDiscordUser> =>
  (state) =>
    Either.gen(function* () {
      yield* findGuild(state, seed.guildId);

      const added = yield* addMember(state, seed);

      return transition(added.state, added.user);
    });

export const installBot =
  ({
    guildId,
    app = DISCORD_EMULATOR_CONNECT_APP,
    permissions = CONNECT_BOT_PERMISSIONS,
  }: DiscordEmulatorBotSeed): DiscordEmulatorAttempt<EmulatedDiscordMember> =>
  (state) =>
    Either.gen(function* () {
      const guild = yield* findGuild(state, guildId);

      const [roleId, minted] = mintId(state);
      const [role, seeded] = addRole(
        {
          ...minted,
          roles: Array.filter(
            minted.roles,
            (existing) => !(existing.guildId === guildId && existing.name === app.name),
          ),
        },
        {
          id: roleId,
          guildId,
          name: app.name,
          permissions: permissions.toString(),
          managed: true,
        },
      );
      const added = yield* addMember(seeded, {
        guildId,
        userId: app.clientId,
        roleIds: [role.id],
      });

      return {
        state: added.state,
        value: added.member,
        dispatches: [guildCreateEvent({ state: added.state, guild, botUserId: app.clientId })],
      };
    });

export const makeGuildSeeds = ({ commit, perform }: DiscordEmulatorStore) => ({
  seedUser: (seed: DiscordEmulatorUserSeed) =>
    commit((state) => {
      const [user, seeded] = addUser(state, seed);

      return transition(seeded, user);
    }),
  seedGuild: (seed?: DiscordEmulatorGuildSeed) => perform(seedGuild(seed)),
  seedRole: (seed: DiscordEmulatorRoleSeed) => perform(seedRole(seed)),
  seedMember: (seed: DiscordEmulatorMemberSeed) => perform(seedMember(seed)),
  installBot: (seed: DiscordEmulatorBotSeed) => perform(installBot(seed)),
  setRolePermissions: ({ roleId, permissions }: DiscordEmulatorRolePermissionsChange) =>
    commit((state) =>
      transition(
        {
          ...state,
          roles: Array.map(state.roles, (role) =>
            role.id === roleId ? { ...role, permissions: permissions.toString() } : role,
          ),
        },
        undefined,
      ),
    ),
});
