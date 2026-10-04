import { describe, expect, it } from "@effect/vitest";
import { Array, HashMap, Option } from "effect";
import {
  categoryNames,
  channelMembers,
  generalChannelId,
  importedChannels,
  toSnapshotChannel,
} from "#chatImport/discord/snapshot/channels";
import {
  discordChannel,
  discordGuild,
  GUILD_ID,
  snowflakeAt,
} from "#chatImport/discord/snapshot/testFixtures";
import { guildPermissions } from "#chatImport/discord/snapshot/visibility";

const CATEGORY_ID = snowflakeAt("2021-01-01T00:00:00.000Z");

const CHANNELS = [
  discordChannel({ id: CATEGORY_ID, type: 4, name: Option.some("Engineering") }),
  discordChannel({ id: snowflakeAt("2021-02-01T00:00:00.000Z"), type: 0, position: 2 }),
  discordChannel({ id: snowflakeAt("2021-02-02T00:00:00.000Z"), type: 5 }),
  discordChannel({ id: snowflakeAt("2021-02-03T00:00:00.000Z"), type: 15 }),
  discordChannel({ id: snowflakeAt("2021-02-04T00:00:00.000Z"), type: 16 }),
  discordChannel({ id: snowflakeAt("2021-02-05T00:00:00.000Z"), type: 2 }),
  discordChannel({ id: snowflakeAt("2021-02-06T00:00:00.000Z"), type: 13 }),
  discordChannel({ id: snowflakeAt("2021-02-07T00:00:00.000Z"), type: 14 }),
];

const guild = guildPermissions(discordGuild());

const everyoneDenied = { id: GUILD_ID, type: 0, allow: "0", deny: "1024" };

describe("importedChannels", () => {
  it("maps Discord channel types to kinds and skips categories and directories", () => {
    expect(Array.map(importedChannels(CHANNELS), ({ kind }) => kind)).toEqual([
      "text",
      "announcement",
      "forum",
      "media",
      "voice",
      "stage",
    ]);
  });
});

describe("generalChannelId", () => {
  const general = discordChannel({ id: "300", name: Option.some("general"), position: 5 });
  const lounge = discordChannel({ id: "301", name: Option.some("lounge"), position: 1 });
  const channels = importedChannels([general, lounge]);

  it("prefers the guild's system channel", () => {
    expect(generalChannelId({ guild: { systemChannelId: Option.some("301") }, channels })).toEqual(
      Option.some("301"),
    );
  });

  it("falls back to a text channel named general", () => {
    expect(generalChannelId({ guild: { systemChannelId: Option.none() }, channels })).toEqual(
      Option.some("300"),
    );
    expect(generalChannelId({ guild: { systemChannelId: Option.some("999") }, channels })).toEqual(
      Option.some("300"),
    );
  });
});

describe("toSnapshotChannel", () => {
  it("names the category, reads the creation time from the id and detects private channels", () => {
    const id = snowflakeAt("2024-05-01T10:00:00.000Z");
    const channel = discordChannel({
      id,
      name: Option.some("secret"),
      topic: Option.some("Plans"),
      parentId: Option.some(CATEGORY_ID),
      permissionOverwrites: [everyoneDenied],
    });

    expect(
      toSnapshotChannel({
        imported: { channel, kind: "text" },
        guildId: GUILD_ID,
        categories: categoryNames(CHANNELS),
        generalId: Option.some(id),
        members: { memberSourceIds: ["u1", "u2"], membersUnknown: false },
      }),
    ).toEqual({
      sourceChannelId: id,
      name: "secret",
      topic: "Plans",
      purpose: "",
      memberCount: 2,
      memberSourceIds: ["u1", "u2"],
      membersUnknown: false,
      isArchived: false,
      isPrivate: true,
      isGeneral: true,
      createdAt: new Date("2024-05-01T10:00:00.000Z"),
      kind: "text",
      categoryName: "Engineering",
      sourceParentId: CATEGORY_ID,
    });
  });

  it("keeps an uncategorised public channel without members", () => {
    expect(
      toSnapshotChannel({
        imported: { channel: discordChannel({ id: "400", type: 15 }), kind: "forum" },
        guildId: GUILD_ID,
        categories: HashMap.empty(),
        generalId: Option.none(),
        members: { memberSourceIds: [], membersUnknown: true },
      }),
    ).toMatchObject({
      kind: "forum",
      isPrivate: false,
      isGeneral: false,
      memberCount: null,
      categoryName: null,
      sourceParentId: null,
    });
  });
});

describe("channelMembers", () => {
  const privateChannel = discordChannel({
    id: "500",
    permissionOverwrites: [everyoneDenied, { id: "staff", type: 0, allow: "1024", deny: "0" }],
  });

  it("lists the members who can view a private channel", () => {
    expect(
      channelMembers({
        guild,
        channel: privateChannel,
        viewers: Option.some([
          { userId: "u1", roleIds: ["staff"] },
          { userId: "u2", roleIds: [] },
          { userId: "owner", roleIds: [] },
        ]),
        authors: ["u2"],
      }),
    ).toEqual({ memberSourceIds: ["u1", "owner"], membersUnknown: false });
  });

  it("marks a private channel unknown when members were not listed", () => {
    expect(
      channelMembers({ guild, channel: privateChannel, viewers: Option.none(), authors: ["u1"] }),
    ).toEqual({ memberSourceIds: [], membersUnknown: true });
  });

  it("uses the human authors of a public channel", () => {
    const channel = discordChannel({ id: "501" });

    expect(
      channelMembers({ guild, channel, viewers: Option.some([]), authors: ["u1", "u3"] }),
    ).toEqual({ memberSourceIds: ["u1", "u3"], membersUnknown: false });
    expect(channelMembers({ guild, channel, viewers: Option.some([]), authors: [] })).toEqual({
      memberSourceIds: [],
      membersUnknown: true,
    });
  });
});
