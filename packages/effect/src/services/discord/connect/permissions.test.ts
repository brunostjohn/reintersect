/** biome-ignore-all lint/suspicious/noBitwiseOperators: Discord permissions and intents are bitfields */

import type { DiscordChannelPermissionsOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { GatewayIntentBits, PermissionFlagsBits } from "discord-api-types/v10";
import { Option } from "effect";
import {
  ALL_DISCORD_PERMISSIONS,
  CONNECT_BOT_PERMISSIONS,
  CONNECT_GATEWAY_INTENTS,
  computeChannelPermissions,
  hasPermissions,
} from "./permissions";

const { ViewChannel, SendMessages, ManageWebhooks, AddReactions, Administrator } =
  PermissionFlagsBits;

const GUILD_ID = "G1";

const ROLE = 0;

const MEMBER = 1;

const role = (id: string, permissions: bigint) => ({ id, permissions: permissions.toString() });

interface OverwriteOptions {
  readonly id: string;
  readonly type: number;
  readonly allow?: bigint;
  readonly deny?: bigint;
}

const overwrite = ({ id, type, allow = 0n, deny = 0n }: OverwriteOptions) => ({
  id,
  type,
  allow: allow.toString(),
  deny: deny.toString(),
});

const compute = (options: Partial<DiscordChannelPermissionsOptions>) =>
  computeChannelPermissions({
    guildId: GUILD_ID,
    ownerId: Option.some("OWNER"),
    roles: [role(GUILD_ID, ViewChannel | SendMessages)],
    member: { userId: "U1", roleIds: [] },
    overwrites: [],
    ...options,
  });

describe("Connect permission constants", () => {
  it("requests exactly the Connect bot permissions", () => {
    expect(CONNECT_BOT_PERMISSIONS).toBe(
      1024n +
        2048n +
        (1n << 38n) +
        (1n << 35n) +
        65_536n +
        64n +
        536_870_912n +
        16_384n +
        (1n << 51n),
    );
    expect(hasPermissions(CONNECT_BOT_PERMISSIONS, PermissionFlagsBits.ManageThreads)).toBe(false);
    expect(hasPermissions(CONNECT_BOT_PERMISSIONS, PermissionFlagsBits.AttachFiles)).toBe(false);
    expect(hasPermissions(CONNECT_BOT_PERMISSIONS, Administrator)).toBe(false);
  });

  it("subscribes to the six Connect gateway intents", () => {
    expect(CONNECT_GATEWAY_INTENTS).toBe(1 + 2 + 32 + 512 + 1024 + 32_768);
    expect(CONNECT_GATEWAY_INTENTS & GatewayIntentBits.GuildPresences).toBe(0);
  });
});

describe("hasPermissions", () => {
  it("needs every required bit", () => {
    expect(hasPermissions(ViewChannel | SendMessages, ViewChannel)).toBe(true);
    expect(hasPermissions(ViewChannel | SendMessages, ViewChannel | SendMessages)).toBe(true);
    expect(hasPermissions(ViewChannel, ViewChannel | SendMessages)).toBe(false);
    expect(hasPermissions(0n, 0n)).toBe(true);
  });
});

describe("computeChannelPermissions", () => {
  it("gives the server owner everything, whatever the overwrites deny", () => {
    const permissions = compute({
      member: { userId: "OWNER", roleIds: [] },
      overwrites: [overwrite({ id: GUILD_ID, type: ROLE, deny: ViewChannel })],
    });

    expect(permissions).toBe(ALL_DISCORD_PERMISSIONS);
    expect(hasPermissions(permissions, ViewChannel | ManageWebhooks | Administrator)).toBe(true);
  });

  it("does not treat anyone as owner when the owner is unknown", () => {
    expect(compute({ ownerId: Option.none() })).toBe(ViewChannel | SendMessages);
  });

  it("gives an administrator role everything, whatever the overwrites deny", () => {
    const permissions = compute({
      roles: [role(GUILD_ID, 0n), role("ADMIN", Administrator)],
      member: { userId: "U1", roleIds: ["ADMIN"] },
      overwrites: [overwrite({ id: "U1", type: MEMBER, deny: ViewChannel })],
    });

    expect(permissions).toBe(ALL_DISCORD_PERMISSIONS);
  });

  it("starts from the everyone role joined with the member's roles", () => {
    const permissions = compute({
      roles: [
        role(GUILD_ID, ViewChannel),
        role("R1", SendMessages),
        role("R2", ManageWebhooks),
        role("OTHER", AddReactions),
      ],
      member: { userId: "U1", roleIds: ["R1", "R2"] },
    });

    expect(permissions).toBe(ViewChannel | SendMessages | ManageWebhooks);
  });

  it("applies the everyone overwrite, deny before allow", () => {
    const permissions = compute({
      overwrites: [
        overwrite({
          id: GUILD_ID,
          type: ROLE,
          deny: ViewChannel | SendMessages,
          allow: ViewChannel,
        }),
      ],
    });

    expect(permissions).toBe(ViewChannel);
  });

  it("joins every role overwrite, so one role's allow beats another role's deny", () => {
    const permissions = compute({
      roles: [role(GUILD_ID, ViewChannel | SendMessages), role("R1", 0n), role("R2", 0n)],
      member: { userId: "U1", roleIds: ["R1", "R2"] },
      overwrites: [
        overwrite({ id: "R1", type: ROLE, deny: ViewChannel | SendMessages }),
        overwrite({ id: "R2", type: ROLE, allow: ViewChannel | AddReactions }),
      ],
    });

    expect(permissions).toBe(ViewChannel | AddReactions);
  });

  it("lets a role overwrite restore what the everyone overwrite denied", () => {
    const permissions = compute({
      roles: [role(GUILD_ID, ViewChannel), role("R1", 0n)],
      member: { userId: "U1", roleIds: ["R1"] },
      overwrites: [
        overwrite({ id: GUILD_ID, type: ROLE, deny: ViewChannel }),
        overwrite({ id: "R1", type: ROLE, allow: ViewChannel }),
      ],
    });

    expect(permissions).toBe(ViewChannel);
  });

  it("applies the member overwrite last, deny before allow", () => {
    const denied = compute({
      roles: [role(GUILD_ID, ViewChannel), role("R1", 0n)],
      member: { userId: "U1", roleIds: ["R1"] },
      overwrites: [
        overwrite({ id: "R1", type: ROLE, allow: SendMessages }),
        overwrite({ id: "U1", type: MEMBER, deny: ViewChannel | SendMessages }),
      ],
    });
    const allowed = compute({
      overwrites: [
        overwrite({ id: GUILD_ID, type: ROLE, deny: ViewChannel }),
        overwrite({ id: "U1", type: MEMBER, deny: ViewChannel, allow: ViewChannel | AddReactions }),
      ],
    });

    expect(denied).toBe(0n);
    expect(allowed).toBe(ViewChannel | SendMessages | AddReactions);
  });

  it("ignores overwrites for roles the member lacks and for other members", () => {
    const permissions = compute({
      roles: [role(GUILD_ID, ViewChannel), role("R9", ManageWebhooks)],
      overwrites: [
        overwrite({ id: "R9", type: ROLE, deny: ViewChannel, allow: ManageWebhooks }),
        overwrite({ id: "U2", type: MEMBER, deny: ViewChannel }),
      ],
    });

    expect(permissions).toBe(ViewChannel);
  });

  it("tells a role overwrite from a member overwrite that shares its id", () => {
    const permissions = compute({
      roles: [role(GUILD_ID, ViewChannel)],
      member: { userId: "SAME", roleIds: [] },
      overwrites: [
        overwrite({ id: "SAME", type: ROLE, deny: ViewChannel }),
        overwrite({ id: "SAME", type: MEMBER, allow: SendMessages }),
      ],
    });

    expect(permissions).toBe(ViewChannel | SendMessages);
  });

  it("applies the everyone overwrite once when the member lists the everyone role", () => {
    const permissions = compute({
      roles: [role(GUILD_ID, ViewChannel | SendMessages)],
      member: { userId: "U1", roleIds: [GUILD_ID] },
      overwrites: [
        overwrite({ id: GUILD_ID, type: ROLE, deny: SendMessages }),
        overwrite({ id: "U1", type: MEMBER, allow: SendMessages }),
      ],
    });

    expect(permissions).toBe(ViewChannel | SendMessages);
  });

  it("resolves a private channel for a bot whose role was added to it", () => {
    const botRole = role("BOT", CONNECT_BOT_PERMISSIONS);
    const hidden = { guildId: GUILD_ID, ownerId: Option.some("OWNER") };
    const privateChannel = [overwrite({ id: GUILD_ID, type: ROLE, deny: ViewChannel })];

    const outside = computeChannelPermissions({
      ...hidden,
      roles: [role(GUILD_ID, ViewChannel), botRole],
      member: { userId: "B1", roleIds: ["BOT"] },
      overwrites: privateChannel,
    });
    const invited = computeChannelPermissions({
      ...hidden,
      roles: [role(GUILD_ID, ViewChannel), botRole],
      member: { userId: "B1", roleIds: ["BOT"] },
      overwrites: [...privateChannel, overwrite({ id: "BOT", type: ROLE, allow: ViewChannel })],
    });

    expect(hasPermissions(outside, ViewChannel)).toBe(false);
    expect(hasPermissions(outside, ManageWebhooks)).toBe(true);
    expect(hasPermissions(invited, CONNECT_BOT_PERMISSIONS)).toBe(true);
  });

  it("reads unparseable permission strings as no permissions", () => {
    const permissions = compute({
      roles: [role(GUILD_ID, ViewChannel), { id: "R1", permissions: "not-a-number" }],
      member: { userId: "U1", roleIds: ["R1"] },
      overwrites: [{ id: GUILD_ID, type: ROLE, allow: "", deny: "oops" }],
    });

    expect(permissions).toBe(ViewChannel);
  });
});
