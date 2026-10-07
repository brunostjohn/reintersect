import type { DiscordMessage, DiscordUser } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { snowflakeToMs } from "@reintersect/discord-export";
import { Option } from "effect";
import { toDiscordMessage } from "#chatImport/discord/crawl/toDiscordMessage";

const CDN = "https://cdn.discordapp.com";

const user = (overrides: Partial<DiscordUser> = {}): DiscordUser => ({
  id: "1100000000000000001",
  username: "ada",
  globalName: Option.some("Ada"),
  avatar: Option.none(),
  bot: false,
  system: false,
  ...overrides,
});

const attachment = (id: string) => ({
  id,
  filename: `${id}.png`,
  title: Option.none(),
  description: Option.none(),
  contentType: Option.some("image/png"),
  size: 2048,
  url: `${CDN}/attachments/1/${id}/${id}.png?ex=1`,
  proxyUrl: Option.none(),
  width: Option.none(),
  height: Option.none(),
  flags: 0,
});

const apiMessage = (overrides: Partial<DiscordMessage> = {}): DiscordMessage => ({
  id: "1300000000000000001",
  channelId: "1200000000000000001",
  type: 0,
  content: "hello",
  author: user(),
  webhookId: Option.none(),
  applicationId: Option.none(),
  timestamp: "2026-09-01T10:00:00.000000+00:00",
  editedTimestamp: Option.none(),
  pinned: false,
  mentions: [],
  mentionRoles: [],
  mentionEveryone: false,
  attachments: [],
  embeds: [],
  reactions: [],
  messageReference: Option.none(),
  referencedMessage: Option.none(),
  messageSnapshots: [],
  thread: Option.none(),
  stickerItems: [],
  poll: Option.none(),
  flags: 0,
  interactionMetadata: Option.none(),
  ...overrides,
});

describe("toDiscordMessage", () => {
  it("maps the API message to the conversion input", () => {
    const mapped = toDiscordMessage(
      apiMessage({
        type: 19,
        editedTimestamp: Option.some("2026-09-01T11:00:00.000000+00:00"),
        pinned: true,
        attachments: [attachment("1500000000000000001")],
        reactions: [
          {
            emoji: {
              id: Option.some("1600000000000000001"),
              name: Option.some("party"),
              animated: true,
            },
            count: 3,
            me: false,
            countDetails: Option.none(),
          },
          {
            emoji: { id: Option.none(), name: Option.some("👍"), animated: false },
            count: 1,
            me: false,
            countDetails: Option.none(),
          },
        ],
        mentions: [
          user({ id: "1100000000000000002", username: "grace", globalName: Option.none() }),
        ],
        mentionRoles: ["1700000000000000001"],
        messageReference: Option.some({
          type: 0,
          messageId: Option.some("1300000000000000000"),
          channelId: Option.none(),
          guildId: Option.none(),
        }),
        stickerItems: [{ id: "1800000000000000001", name: "wave" }],
        poll: Option.some({
          question: { text: Option.some("Lunch?") },
          answers: [
            { answerId: Option.some(1), pollMedia: { text: Option.some("Pizza") } },
            { answerId: Option.some(2), pollMedia: { text: Option.none() } },
          ],
        }),
      }),
      { cdnBaseUrl: CDN },
    );

    expect(mapped).toEqual({
      id: "1300000000000000001",
      channelId: "1200000000000000001",
      type: 19,
      content: "hello",
      author: {
        id: "1100000000000000001",
        username: "ada",
        displayName: "Ada",
        avatarUrl: expect.stringContaining(`${CDN}/embed/avatars/`),
        isBot: false,
      },
      isWebhook: false,
      timestampMs: Date.parse("2026-09-01T10:00:00Z"),
      editedTimestampMs: Date.parse("2026-09-01T11:00:00Z"),
      pinned: true,
      attachments: [
        {
          id: "1500000000000000001",
          filename: "1500000000000000001.png",
          contentType: "image/png",
          sizeBytes: 2048,
          url: `${CDN}/attachments/1/1500000000000000001/1500000000000000001.png?ex=1`,
          localPath: null,
        },
      ],
      reactions: [
        { name: "party", emojiId: "1600000000000000001", animated: true, count: 3 },
        { name: "👍", emojiId: null, animated: false, count: 1 },
      ],
      mentions: [{ id: "1100000000000000002", displayName: "grace" }],
      mentionRoleIds: ["1700000000000000001"],
      referencedMessageId: "1300000000000000000",
      forwarded: [],
      stickers: [{ id: "1800000000000000001", name: "wave" }],
      embeds: [],
      poll: { question: "Lunch?", answers: ["Pizza", ""] },
    });
  });

  it("marks bots, system users and webhooks and keeps forwarded attachments", () => {
    const forwarded = toDiscordMessage(
      apiMessage({
        author: user({ bot: true, avatar: Option.some("abc") }),
        webhookId: Option.some("1900000000000000001"),
        messageReference: Option.some({
          type: 1,
          messageId: Option.some("1300000000000000000"),
          channelId: Option.none(),
          guildId: Option.none(),
        }),
        messageSnapshots: [
          {
            message: {
              content: "shared",
              attachments: [attachment("1500000000000000002")],
              embeds: [],
              timestamp: Option.none(),
            },
          },
        ],
      }),
      { cdnBaseUrl: CDN },
    );
    const system = toDiscordMessage(apiMessage({ author: user({ system: true }) }), {
      cdnBaseUrl: CDN,
    });

    expect(forwarded.author.isBot).toBe(true);
    expect(forwarded.author.avatarUrl).toContain("/avatars/1100000000000000001/abc");
    expect(forwarded.isWebhook).toBe(true);
    expect(forwarded.referencedMessageId).toBeNull();
    expect(forwarded.forwarded).toEqual([
      {
        content: "shared",
        attachments: [expect.objectContaining({ id: "1500000000000000002", localPath: null })],
      },
    ]);
    expect(system.author.isBot).toBe(true);
  });

  it("falls back to the snowflake time when the timestamp does not parse", () => {
    const mapped = toDiscordMessage(apiMessage({ timestamp: "not a date" }), {
      cdnBaseUrl: CDN,
    });

    expect(mapped.timestampMs).toBe(snowflakeToMs(mapped.id));
  });
});
