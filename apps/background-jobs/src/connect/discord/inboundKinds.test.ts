import type { DiscordConvertContext } from "@reintersect/discord-export";
import { describe, expect, it } from "@effect/vitest";
import { DiscordMessageSchema } from "@reintersect/effect/services";
import { paragraphNode, textNode } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Option, Schema } from "effect";
import { noticeLine } from "#connect/chat/standInInbound";
import { convertDiscordWire, discordInboundLines } from "#connect/discord/inboundKinds";
import { contentHash } from "#connect/transform";

const GUILD_ID = "1100000000000000001";
const CHANNEL_ID = "1200000000000000001";
const MESSAGE_ID = "1300000000000000001";
const MESSAGE_URL = `https://discord.com/channels/${GUILD_ID}/${CHANNEL_ID}/${MESSAGE_ID}`;

const context: DiscordConvertContext = {
  people: new Map(),
  channels: new Map(),
  customEmoji: new Map(),
  roles: new Map(),
};

const wire = (fields: { readonly [field: string]: unknown }) =>
  Schema.decodeUnknownSync(DiscordMessageSchema)({
    id: MESSAGE_ID,
    channel_id: CHANNEL_ID,
    type: 0,
    content: "",
    author: { id: "1400000000000000001", username: "grace" },
    timestamp: "2026-10-04T12:00:00.000Z",
    ...fields,
  });

const convert = (fields: { readonly [field: string]: unknown }) =>
  convertDiscordWire({
    wire: wire(fields),
    context,
    cdnBaseUrl: "https://cdn.discordapp.com",
    guildId: GUILD_ID,
  });

const text = (value: string) => paragraphNode([textNode(value)]);

const openOnDiscord = (sentence: string, action = "Open it on Discord.") =>
  noticeLine({ sentence, action, href: Option.some(MESSAGE_URL) });

const forward = (snapshot: { readonly [field: string]: unknown }) => ({
  message_reference: { type: 1, message_id: "1300000000000000009", channel_id: CHANNEL_ID },
  message_snapshots: [{ message: snapshot }],
});

const attachment = (id: string) => ({
  id,
  filename: "plan.png",
  size: 4,
  url: `https://cdn.discordapp.com/attachments/${CHANNEL_ID}/${id}/plan.png`,
});

describe("convertDiscordWire", () => {
  it.effect("renders a Discord GIF preview inline without its standalone provider link", () =>
    Effect.gen(function* () {
      const converted = yield* convert({
        content: "https://klipy.com/gifs/greetings-PSr",
        embeds: [
          {
            type: "gifv",
            url: "https://klipy.com/gifs/greetings-PSr",
            title: "Greetings",
            thumbnail: { url: "https://static.klipy.com/greeting.webp" },
            video: { url: "https://static.klipy.com/greeting.mp4" },
          },
        ],
      });

      expect(converted.body).toEqual([
        {
          type: "image",
          attrs: {
            src: "https://static.klipy.com/greeting.webp",
            alt: "Greetings",
          },
        },
      ]);
      expect(converted.plainText).toBe("");
    }),
  );

  it.effect("keeps a caption alongside an embedded image", () =>
    Effect.gen(function* () {
      const converted = yield* convert({
        content: "Hello!",
        embeds: [{ type: "image", image: { url: "https://example.com/hello.gif" } }],
      });

      expect(converted.body).toEqual([
        text("Hello!"),
        {
          type: "image",
          attrs: {
            src: "https://example.com/hello.gif",
            alt: "",
          },
        },
      ]);
      expect(converted.plainText).toBe("Hello!");
    }),
  );

  it.effect("does not promote ordinary link thumbnails, unsafe URLs or hidden embeds", () =>
    Effect.gen(function* () {
      const cases = [
        {
          content: "https://example.com/article",
          embeds: [
            {
              type: "article",
              url: "https://example.com/article",
              image: { url: "https://example.com/cover.png" },
            },
          ],
        },
        { embeds: [{ type: "link", thumbnail: { url: "https://example.com/preview.webp" } }] },
        { embeds: [{ type: "gifv", thumbnail: { url: "javascript:alert(1)" } }] },
        {
          flags: 4,
          embeds: [{ type: "gifv", thumbnail: { url: "https://example.com/preview.webp" } }],
        },
        {
          content: "||https://example.com/secret||",
          embeds: [{ type: "gifv", thumbnail: { url: "https://example.com/preview.webp" } }],
        },
      ];

      for (const fields of cases) {
        const converted = yield* convert(fields);
        expect(converted.body.some(({ type }) => type === "image")).toBe(false);
        if (fields.content === "https://example.com/article") {
          expect(converted.plainText).toBe(fields.content);
        }
      }
    }),
  );

  it.effect("leaves an ordinary message exactly as the converter wrote it", () =>
    Effect.gen(function* () {
      const converted = yield* convert({ content: "Shipping on Thursday." });

      expect(converted).toEqual({
        body: [text("Shipping on Thursday.")],
        plainText: "Shipping on Thursday.",
        hash: contentHash([text("Shipping on Thursday.")]),
      });
    }),
  );

  it.effect("names a sticker sent on its own", () =>
    Effect.gen(function* () {
      const converted = yield* convert({ sticker_items: [{ id: "1", name: "Wave" }] });

      expect(converted.body).toEqual([text("Sticker: Wave")]);
      expect(converted.plainText).toBe("Sticker: Wave");
    }),
  );

  it.effect("names a sticker after the words it came with", () =>
    Effect.gen(function* () {
      const converted = yield* convert({
        content: "Morning all",
        sticker_items: [{ id: "1", name: "Wave" }],
      });

      expect(converted.body).toEqual([text("Morning all"), text("Sticker: Wave")]);
      expect(converted.plainText).toBe("Morning all\nSticker: Wave");
    }),
  );

  it.effect("shows a poll's question and answers with a link to vote", () =>
    Effect.gen(function* () {
      const converted = yield* convert({
        poll: {
          question: { text: "Ship on Friday?" },
          answers: [
            { answer_id: 1, poll_media: { text: "Yes" } },
            { answer_id: 2, poll_media: { text: "No" } },
          ],
        },
      });

      expect(Array.map(converted.body, ({ type }) => type)).toEqual([
        "paragraph",
        "bulletList",
        "paragraph",
      ]);
      expect(Array.head(converted.body)).toEqual(Option.some(text("Ship on Friday?")));
      expect(Array.last(converted.body)).toEqual(
        Option.some(openOnDiscord("This is a poll.", "Vote on Discord.")),
      );
      expect(converted.plainText).toBe("Ship on Friday?\nYes\nNo");
    }),
  );

  it.effect("says a message was forwarded above the words it carries", () =>
    Effect.gen(function* () {
      const converted = yield* convert(forward({ content: "Shipping on Thursday." }));

      expect(converted.body).toEqual([
        text("Forwarded a message."),
        { type: "blockquote", content: [text("Shipping on Thursday.")] },
      ]);
      expect(converted.plainText).toBe("Shipping on Thursday.");
    }),
  );

  it.effect("links a forward that carries nothing Reintersect can show", () =>
    Effect.gen(function* () {
      const converted = yield* convert(
        forward({ content: "", embeds: [{ title: "Launch checklist" }] }),
      );

      expect(converted.body).toEqual([openOnDiscord("Forwarded a message.")]);
      expect(converted.plainText).toBe("");
    }),
  );

  it.effect("leaves a forward of files alone to the line the files leave", () =>
    Effect.gen(function* () {
      const converted = yield* convert(forward({ content: "", attachments: [attachment("9")] }));

      expect(converted.body).toEqual([]);
    }),
  );

  it.effect("hides spoiler text and links the original once, however many spoilers", () =>
    Effect.gen(function* () {
      const converted = yield* convert({ content: "the answer is ||42|| or ||43||" });

      expect(converted.body).toEqual([
        paragraphNode([
          textNode("the answer is "),
          textNode("(spoiler)"),
          textNode(" or "),
          textNode("(spoiler)"),
        ]),
        openOnDiscord("Part of this message is hidden as a spoiler."),
      ]);
      expect(converted.plainText).toBe("the answer is (spoiler) or (spoiler)");
    }),
  );

  it.effect("links the original when the spoiler is inside a forwarded message", () =>
    Effect.gen(function* () {
      const converted = yield* convert(forward({ content: "it was ||the butler||" }));

      expect(Array.last(converted.body)).toEqual(
        Option.some(openOnDiscord("Part of this message is hidden as a spoiler.")),
      );
      expect(converted.plainText).toBe("it was (spoiler)");
    }),
  );
});

describe("discordInboundLines", () => {
  it("links every line to the message on Discord", () => {
    const { originUrl, standIn } = discordInboundLines(GUILD_ID, wire({}));

    expect(originUrl).toEqual(Option.some(MESSAGE_URL));
    expect(standIn).toEqual(openOnDiscord("A Discord message Reintersect can't show."));
  });

  it("names an embed by its title when the message is nothing else", () => {
    const { standIn } = discordInboundLines(
      GUILD_ID,
      wire({ embeds: [{ description: "No title here" }, { title: " Launch checklist " }] }),
    );

    expect(standIn).toEqual(openOnDiscord("Shared “Launch checklist”."));
  });
});
