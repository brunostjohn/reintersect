import type { DiscordMessage } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { Array, HashMap, Option } from "effect";
import { assembleSnapshot, emojiManifest } from "#chatImport/discord/snapshot/assemble";
import {
  discordChannel,
  discordGuild,
  discordMember,
  discordMessage,
  discordThread,
  discordUser,
  GUILD_ID,
  snowflakeAt,
} from "#chatImport/discord/snapshot/testFixtures";

const CDN = "https://cdn.discord.test";

const WINDOW_START_MS = Date.parse("2026-08-25T12:00:00.000Z");

const GENERAL_ID = snowflakeAt("2024-01-01T00:00:00.000Z");

const SECRET_ID = snowflakeAt("2024-01-02T00:00:00.000Z");

const ADA = discordUser({ id: "ada", globalName: Option.some("Ada") });

const GRACE = discordUser({ id: "grace", username: "grace" });

const GITHUB = discordUser({ id: "github", username: "GitHub", bot: true });

const guild = discordGuild({
  systemChannelId: Option.some(GENERAL_ID),
  roles: [
    { id: GUILD_ID, name: "@everyone", permissions: "1024", position: 0, managed: false },
    { id: "staff", name: "Staff", permissions: "0", position: 1, managed: false },
    { id: "admins", name: "Admins", permissions: "8", position: 2, managed: false },
  ],
  emojis: [
    { id: "e1", name: Option.some("party"), animated: false, available: true },
    { id: "e2", name: Option.some("dance"), animated: true, available: true },
    { id: "e3", name: Option.none(), animated: false, available: true },
  ],
});

const channels = [
  discordChannel({
    id: GENERAL_ID,
    name: Option.some("lobby"),
    lastMessageId: Option.some(snowflakeAt("2026-09-20T00:00:00.000Z")),
  }),
  discordChannel({
    id: SECRET_ID,
    name: Option.some("secret"),
    permissionOverwrites: [
      { id: GUILD_ID, type: 0, allow: "0", deny: "1024" },
      { id: "staff", type: 0, allow: "1024", deny: "0" },
    ],
  }),
];

const samples = HashMap.fromIterable<string, ReadonlyArray<DiscordMessage>>([
  [
    GENERAL_ID,
    [
      discordMessage({
        id: snowflakeAt("2026-09-20T00:00:00.000Z"),
        channelId: GENERAL_ID,
        author: ADA,
      }),
      discordMessage({
        id: snowflakeAt("2026-09-19T00:00:00.000Z"),
        channelId: GENERAL_ID,
        author: GITHUB,
      }),
    ],
  ],
]);

const read = { guild, channels, threads: [], samples, windowStartMs: WINDOW_START_MS };

describe("emojiManifest", () => {
  it("maps named custom emoji to their CDN images", () => {
    expect(emojiManifest({ guild, cdnBaseUrl: CDN })).toEqual({
      party: `${CDN}/emojis/e1.png`,
      dance: `${CDN}/emojis/e2.gif`,
    });
  });
});

describe("assembleSnapshot", () => {
  it("computes private channel members from roles when members are listed", () => {
    const snapshot = assembleSnapshot({
      read: {
        ...read,
        members: Option.some([
          { ...discordMember(ADA, ["staff"]), nick: Option.some("Ada L.") },
          discordMember(GRACE),
          discordMember(discordUser({ id: "boss" }), ["admins"]),
          discordMember(GITHUB),
        ]),
      },
      cdnBaseUrl: CDN,
    });

    expect(
      Array.map(
        snapshot.channels,
        ({ sourceChannelId, isGeneral, isPrivate, memberSourceIds }) => ({
          sourceChannelId,
          isGeneral,
          isPrivate,
          memberSourceIds,
        }),
      ),
    ).toEqual([
      { sourceChannelId: GENERAL_ID, isGeneral: true, isPrivate: false, memberSourceIds: ["ada"] },
      {
        sourceChannelId: SECRET_ID,
        isGeneral: false,
        isPrivate: true,
        memberSourceIds: ["ada", "boss"],
      },
    ]);
    expect(
      Array.map(snapshot.people, ({ sourceUserId, displayName, username, isBot, isAdmin }) => ({
        sourceUserId,
        displayName,
        username,
        isBot,
        isAdmin,
      })),
    ).toEqual([
      {
        sourceUserId: "ada",
        displayName: "Ada L.",
        username: "user-ada",
        isBot: false,
        isAdmin: false,
      },
      {
        sourceUserId: "grace",
        displayName: "grace",
        username: "grace",
        isBot: false,
        isAdmin: false,
      },
      {
        sourceUserId: "boss",
        displayName: "user-boss",
        username: "user-boss",
        isBot: false,
        isAdmin: true,
      },
      {
        sourceUserId: "github",
        displayName: "GitHub",
        username: "GitHub",
        isBot: true,
        isAdmin: false,
      },
    ]);
    expect(Array.map(snapshot.evidence, ({ recentMessageCount }) => recentMessageCount)).toEqual([
      2, 0,
    ]);
  });

  it("takes people from the sampled authors when members are not listed", () => {
    const snapshot = assembleSnapshot({
      read: { ...read, members: Option.none() },
      cdnBaseUrl: CDN,
    });

    expect(
      Array.map(snapshot.people, ({ sourceUserId, isBot }) => ({ sourceUserId, isBot })),
    ).toEqual([
      { sourceUserId: "ada", isBot: false },
      { sourceUserId: "github", isBot: true },
    ]);
    expect(
      Array.map(snapshot.channels, ({ memberSourceIds, membersUnknown }) => ({
        memberSourceIds,
        membersUnknown,
      })),
    ).toEqual([
      { memberSourceIds: ["ada"], membersUnknown: false },
      { memberSourceIds: [], membersUnknown: true },
    ]);
  });

  it("lists a private thread as its own left-out row with its participants, apart from its parent", () => {
    const threadId = snowflakeAt("2026-09-10T00:00:00.000Z");
    const replyId = snowflakeAt("2026-09-11T00:00:00.000Z");
    const publicThreadId = snowflakeAt("2026-09-12T00:00:00.000Z");
    const snapshot = assembleSnapshot({
      read: {
        ...read,
        threads: [
          discordThread({
            id: threadId,
            parentId: Option.some(GENERAL_ID),
            type: 12,
            name: Option.some("comp-review"),
            ownerId: Option.some("ada"),
            messageCount: Option.some(9),
            lastMessageId: Option.some(replyId),
          }),
          discordThread({
            id: publicThreadId,
            parentId: Option.some(GENERAL_ID),
            messageCount: Option.some(3),
            ownerId: Option.some("grace"),
          }),
        ],
        samples: HashMap.set(samples, threadId, [
          discordMessage({ id: replyId, channelId: threadId, author: GRACE }),
          discordMessage({ id: threadId, channelId: threadId, author: GITHUB }),
        ]),
        members: Option.some([discordMember(ADA), discordMember(GRACE), discordMember(GITHUB)]),
      },
      cdnBaseUrl: CDN,
    });
    const thread = Array.findFirst(
      snapshot.channels,
      ({ sourceChannelId }) => sourceChannelId === threadId,
    );

    expect(Option.getOrNull(thread)).toMatchObject({
      name: "comp-review",
      kind: "privateThread",
      isPrivate: true,
      sourceParentId: GENERAL_ID,
      memberSourceIds: ["ada", "grace"],
      membersUnknown: false,
    });
    expect(
      Array.findFirst(snapshot.channels, ({ sourceChannelId }) => sourceChannelId === GENERAL_ID),
    ).toEqual(Option.some(expect.objectContaining({ memberSourceIds: ["ada", "grace"] })));
    expect(
      Array.findFirst(snapshot.evidence, ({ sourceChannelId }) => sourceChannelId === GENERAL_ID),
    ).toEqual(Option.some(expect.objectContaining({ recentMessageCount: 5 })));
  });
});
