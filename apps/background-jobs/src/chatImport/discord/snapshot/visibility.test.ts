import { describe, expect, it } from "@effect/vitest";
import { discordGuild, GUILD_ID } from "#chatImport/discord/snapshot/testFixtures";
import {
  canViewChannel,
  everyoneCannotView,
  guildPermissions,
  isAdministrator,
} from "#chatImport/discord/snapshot/visibility";

const VIEW = "1024";

const ADMIN = "8";

const guild = guildPermissions(
  discordGuild({
    roles: [
      { id: GUILD_ID, name: "@everyone", permissions: VIEW, position: 0, managed: false },
      { id: "role-admin", name: "Admin", permissions: ADMIN, position: 3, managed: false },
      { id: "role-staff", name: "Staff", permissions: "0", position: 2, managed: false },
      { id: "role-muted", name: "Muted", permissions: "0", position: 1, managed: false },
    ],
  }),
);

const everyoneDenied = { id: GUILD_ID, type: 0, allow: "0", deny: VIEW };

const staffAllowed = { id: "role-staff", type: 0, allow: VIEW, deny: "0" };

describe("everyoneCannotView", () => {
  it("marks a channel private when @everyone is denied View Channel", () => {
    expect(everyoneCannotView(guild, [everyoneDenied])).toBe(true);
  });

  it("ignores role and member overwrites that only look like @everyone", () => {
    expect(everyoneCannotView(guild, [{ ...everyoneDenied, type: 1 }])).toBe(false);
    expect(everyoneCannotView(guild, [{ ...staffAllowed, deny: VIEW }])).toBe(false);
    expect(everyoneCannotView(guild, [])).toBe(false);
  });

  it("marks a channel private when the @everyone role itself can't view channels", () => {
    const gated = guildPermissions(
      discordGuild({
        roles: [{ id: GUILD_ID, name: "@everyone", permissions: "0", position: 0, managed: false }],
      }),
    );

    expect(everyoneCannotView(gated, [])).toBe(true);
    expect(everyoneCannotView(gated, [staffAllowed])).toBe(true);
    expect(everyoneCannotView(gated, [{ ...everyoneDenied, allow: VIEW, deny: "0" }])).toBe(false);
  });
});

describe("canViewChannel", () => {
  it("lets Administrator and the owner bypass every overwrite", () => {
    const overwrites = [
      everyoneDenied,
      { id: "role-admin", type: 0, allow: "0", deny: VIEW },
      { id: "admin-user", type: 1, allow: "0", deny: VIEW },
    ];

    expect(
      canViewChannel({
        guild,
        overwrites,
        viewer: { userId: "admin-user", roleIds: ["role-admin"] },
      }),
    ).toBe(true);
    expect(canViewChannel({ guild, overwrites, viewer: { userId: "owner", roleIds: [] } })).toBe(
      true,
    );
  });

  it("hides a channel whose @everyone overwrite denies View Channel", () => {
    expect(
      canViewChannel({
        guild,
        overwrites: [everyoneDenied],
        viewer: { userId: "member", roleIds: [] },
      }),
    ).toBe(false);
  });

  it("shows a private channel to a role that is allowed in", () => {
    expect(
      canViewChannel({
        guild,
        overwrites: [everyoneDenied, staffAllowed],
        viewer: { userId: "member", roleIds: ["role-staff"] },
      }),
    ).toBe(true);
  });

  it("lets any allowing role win over another role's deny", () => {
    expect(
      canViewChannel({
        guild,
        overwrites: [{ id: "role-muted", type: 0, allow: "0", deny: VIEW }, staffAllowed],
        viewer: { userId: "member", roleIds: ["role-muted", "role-staff"] },
      }),
    ).toBe(true);
  });

  it("applies the member overwrite last", () => {
    expect(
      canViewChannel({
        guild,
        overwrites: [everyoneDenied, { id: "guest", type: 1, allow: VIEW, deny: "0" }],
        viewer: { userId: "guest", roleIds: [] },
      }),
    ).toBe(true);
    expect(
      canViewChannel({
        guild,
        overwrites: [
          everyoneDenied,
          staffAllowed,
          { id: "member", type: 1, allow: "0", deny: VIEW },
        ],
        viewer: { userId: "member", roleIds: ["role-staff"] },
      }),
    ).toBe(false);
  });

  it("starts from the roles' base permissions when no overwrite applies", () => {
    const gated = guildPermissions(
      discordGuild({
        roles: [
          { id: GUILD_ID, name: "@everyone", permissions: "0", position: 0, managed: false },
          { id: "role-staff", name: "Staff", permissions: VIEW, position: 1, managed: false },
        ],
      }),
    );

    expect(
      canViewChannel({ guild: gated, overwrites: [], viewer: { userId: "a", roleIds: [] } }),
    ).toBe(false);
    expect(
      canViewChannel({
        guild: gated,
        overwrites: [],
        viewer: { userId: "b", roleIds: ["role-staff"] },
      }),
    ).toBe(true);
  });
});

describe("isAdministrator", () => {
  it("counts the owner and Administrator roles", () => {
    expect(isAdministrator(guild, { userId: "owner", roleIds: [] })).toBe(true);
    expect(isAdministrator(guild, { userId: "a", roleIds: ["role-admin"] })).toBe(true);
    expect(isAdministrator(guild, { userId: "b", roleIds: ["role-staff"] })).toBe(false);
  });
});
