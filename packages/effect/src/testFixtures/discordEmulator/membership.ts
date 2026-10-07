import type { DiscordEmulatorMemberSeed } from "#testFixtures/discordEmulator/guildSeeding";
import type {
  DiscordEmulatorApp,
  DiscordEmulatorState,
  DiscordEmulatorStore,
  EmulatedDiscordGrant,
} from "#testFixtures/discordEmulator/types";
import { GatewayDispatchEvents } from "discord-api-types/v10";
import { Array, Either, Option } from "effect";
import { fromString } from "effect/BigInt";
import {
  DISCORD_EMULATOR_APPS,
  DISCORD_EMULATOR_CONNECT_APP,
} from "#testFixtures/discordEmulator/apps";
import {
  guildDeleteEvent,
  memberEvent,
  memberRemoveEvent,
} from "#testFixtures/discordEmulator/events";
import { addMember, installBot } from "#testFixtures/discordEmulator/guildSeeding";
import { DISCORD_EMULATOR_FAILURES, ensure } from "#testFixtures/discordEmulator/replies";
import { mintId } from "#testFixtures/discordEmulator/snowflake";
import {
  findGuild,
  findMember,
  findUser,
  followedBy,
  transition,
} from "#testFixtures/discordEmulator/state";

const CODE_PREFIX = "emulated-discord-code-";

const BOT_SCOPE = "bot";

export interface DiscordEmulatorAuthorizeOptions {
  readonly authorizeUrl: string;
  readonly userId: string;
  readonly guildId?: string;
}

export interface DiscordEmulatorAuthorization {
  readonly code: string;
  readonly state: string;
  readonly redirectUri: string;
  readonly guildId: Option.Option<string>;
}

export interface DiscordEmulatorMemberTarget {
  readonly guildId: string;
  readonly userId: string;
}

export interface DiscordEmulatorMemberUpdate extends DiscordEmulatorMemberTarget {
  readonly nick?: string;
  readonly roleIds?: ReadonlyArray<string>;
}

export interface DiscordEmulatorBotRemoval {
  readonly guildId: string;
  readonly app?: DiscordEmulatorApp;
}

const withoutMember = (
  state: DiscordEmulatorState,
  { guildId, userId }: DiscordEmulatorMemberTarget,
) => ({
  ...state,
  members: Array.filter(
    state.members,
    (member) => !(member.guildId === guildId && member.userId === userId),
  ),
});

const authorize =
  ({ authorizeUrl, userId, guildId }: DiscordEmulatorAuthorizeOptions) =>
  (state: DiscordEmulatorState) =>
    Either.gen(function* () {
      const query = new URL(authorizeUrl).searchParams;
      const app = yield* Either.fromOption(
        Array.findFirst(
          DISCORD_EMULATOR_APPS,
          ({ clientId }) => clientId === query.get("client_id"),
        ),
        () => DISCORD_EMULATOR_FAILURES.invalidClient,
      );
      const user = yield* findUser(state, userId);

      const scope = query.get("scope") ?? "";
      const redirectUri = query.get("redirect_uri") ?? "";

      yield* ensure(
        query.get("response_type") === "code" && redirectUri !== "",
        DISCORD_EMULATOR_FAILURES.invalidGrant,
      );

      const joined = Array.contains(scope.split(" "), BOT_SCOPE)
        ? Either.map(
            installBot({
              guildId: guildId ?? query.get("guild_id") ?? "",
              app,
              permissions: Option.getOrElse(fromString(query.get("permissions") ?? "0"), () => 0n),
            })(state),
            (joining) => ({ ...joining, value: Option.some(joining.value.guildId) }),
          )
        : Either.right(transition(state, Option.none<string>()));
      const installed = yield* joined;

      return followedBy(installed, (next, grantedGuildId) => {
        const [id, minted] = mintId(next);
        const grant: EmulatedDiscordGrant = {
          code: `${CODE_PREFIX}${id}`,
          clientId: app.clientId,
          userId: user.id,
          redirectUri,
          scope,
          guildId: grantedGuildId,
          redeemed: false,
        };

        return transition({ ...minted, grants: Array.append(minted.grants, grant) }, {
          code: grant.code,
          state: query.get("state") ?? "",
          redirectUri,
          guildId: grantedGuildId,
        } satisfies DiscordEmulatorAuthorization);
      });
    });

const join = (seed: DiscordEmulatorMemberSeed) => (state: DiscordEmulatorState) =>
  Either.gen(function* () {
    yield* findGuild(state, seed.guildId);

    const added = yield* addMember(state, seed);

    return {
      state: added.state,
      value: added.user,
      dispatches: [
        memberEvent({
          type: GatewayDispatchEvents.GuildMemberAdd,
          state: added.state,
          member: added.member,
        }),
      ],
    };
  });

const updateMember =
  ({ guildId, userId, nick, roleIds }: DiscordEmulatorMemberUpdate) =>
  (state: DiscordEmulatorState) =>
    Either.map(findMember(state, { guildId, userId }), (member) => {
      const updated = {
        ...member,
        nick: Option.orElse(Option.fromNullable(nick), () => member.nick),
        roleIds: roleIds ?? member.roleIds,
      };
      const others = withoutMember(state, member);
      const next = { ...others, members: Array.append(others.members, updated) };

      return {
        state: next,
        value: updated,
        dispatches: [
          memberEvent({
            type: GatewayDispatchEvents.GuildMemberUpdate,
            state: next,
            member: updated,
          }),
        ],
      };
    });

const leave = (target: DiscordEmulatorMemberTarget) => (state: DiscordEmulatorState) =>
  Either.map(findMember(state, { guildId: target.guildId, userId: target.userId }), (member) => ({
    state: withoutMember(state, member),
    value: member,
    dispatches: [memberRemoveEvent(state, member)],
  }));

const removeBot =
  ({ guildId, app = DISCORD_EMULATOR_CONNECT_APP }: DiscordEmulatorBotRemoval) =>
  (state: DiscordEmulatorState) =>
    Either.map(findMember(state, { guildId, userId: app.clientId }), (member) => ({
      state: withoutMember(state, member),
      value: member,
      dispatches: [guildDeleteEvent(guildId)],
    }));

export const makeMembership = ({ perform }: DiscordEmulatorStore) => ({
  authorize: (options: DiscordEmulatorAuthorizeOptions) => perform(authorize(options)),
  join: (seed: DiscordEmulatorMemberSeed) => perform(join(seed)),
  updateMember: (update: DiscordEmulatorMemberUpdate) => perform(updateMember(update)),
  leave: (target: DiscordEmulatorMemberTarget) => perform(leave(target)),
  removeBot: (removal: DiscordEmulatorBotRemoval) => perform(removeBot(removal)),
});
