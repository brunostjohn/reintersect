import type {
  DiscordGuild,
  DiscordMember,
  DiscordPermissionOverwrite,
} from "@reintersect/effect/services";
import { Array, HashMap, HashSet, Option } from "effect";

const ADMINISTRATOR = 8n;

const VIEW_CHANNEL = 1024n;

const ROLE_OVERWRITE = 0;

const MEMBER_OVERWRITE = 1;

interface RoleGrants {
  readonly administrator: boolean;
  readonly viewChannel: boolean;
}

interface ViewChange {
  readonly allow: boolean;
  readonly deny: boolean;
}

export interface GuildPermissions {
  readonly guildId: string;
  readonly ownerId: Option.Option<string>;
  readonly roles: HashMap.HashMap<string, RoleGrants>;
}

export interface Viewer {
  readonly userId: string;
  readonly roleIds: ReadonlyArray<string>;
}

const grants = (bits: string, flag: bigint) =>
  Option.liftThrowable((value: string) => BigInt(value))(bits).pipe(
    Option.exists((value) => (value / flag) % 2n === 1n),
  );

const viewChange = (overwrites: ReadonlyArray<DiscordPermissionOverwrite>) =>
  ({
    allow: Array.some(overwrites, ({ allow }) => grants(allow, VIEW_CHANNEL)),
    deny: Array.some(overwrites, ({ deny }) => grants(deny, VIEW_CHANNEL)),
  }) satisfies ViewChange;

const applyViewChange = (canView: boolean, { allow, deny }: ViewChange) =>
  allow || (canView && !deny);

export const viewerOf = (member: DiscordMember) =>
  ({ userId: member.user.id, roleIds: member.roles }) satisfies Viewer;

export const guildPermissions = (guild: Pick<DiscordGuild, "id" | "ownerId" | "roles">) =>
  ({
    guildId: guild.id,
    ownerId: guild.ownerId,
    roles: HashMap.fromIterable(
      Array.map(
        guild.roles,
        ({ id, permissions }) =>
          [
            id,
            {
              administrator: grants(permissions, ADMINISTRATOR),
              viewChannel: grants(permissions, VIEW_CHANNEL),
            },
          ] as const,
      ),
    ),
  }) satisfies GuildPermissions;

const roleGrantsOf = (guild: GuildPermissions, viewer: Viewer) =>
  Array.filterMap([guild.guildId, ...viewer.roleIds], (roleId) => HashMap.get(guild.roles, roleId));

export const isAdministrator = (guild: GuildPermissions, viewer: Viewer) =>
  Option.contains(guild.ownerId, viewer.userId) ||
  Array.some(roleGrantsOf(guild, viewer), ({ administrator }) => administrator);

export const everyoneCannotView = (
  guildId: string,
  overwrites: ReadonlyArray<DiscordPermissionOverwrite>,
) =>
  Array.some(
    overwrites,
    ({ id, type, deny }) => type === ROLE_OVERWRITE && id === guildId && grants(deny, VIEW_CHANNEL),
  );

interface CanViewChannelOptions {
  readonly guild: GuildPermissions;
  readonly overwrites: ReadonlyArray<DiscordPermissionOverwrite>;
  readonly viewer: Viewer;
}

export const canViewChannel = ({ guild, overwrites, viewer }: CanViewChannelOptions) => {
  if (isAdministrator(guild, viewer)) return true;

  const roleIds = HashSet.fromIterable(viewer.roleIds);
  const [roleOverwrites, memberOverwrites] = Array.partition(
    overwrites,
    ({ type }) => type === MEMBER_OVERWRITE,
  );

  return Array.reduce(
    [
      viewChange(Array.filter(roleOverwrites, ({ id }) => id === guild.guildId)),
      viewChange(
        Array.filter(roleOverwrites, ({ id }) => id !== guild.guildId && HashSet.has(roleIds, id)),
      ),
      viewChange(Array.filter(memberOverwrites, ({ id }) => id === viewer.userId)),
    ],
    Array.some(roleGrantsOf(guild, viewer), ({ viewChannel }) => viewChannel),
    applyViewChange,
  );
};
