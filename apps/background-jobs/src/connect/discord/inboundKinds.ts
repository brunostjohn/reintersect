import type { ConvertedMessage } from "@reintersect/chat-import";
import type { DiscordConvertContext } from "@reintersect/discord-export";
import type { DiscordMessage as DiscordApiMessage } from "@reintersect/effect/services";
import type { InboundLines } from "#connect/chat/standInInbound";
import type { ChatConvertedInbound } from "#connect/chat/types";
import { m } from "@reintersect/copy/messages";
import { convertDiscordMessage, hasDiscordSpoiler } from "@reintersect/discord-export";
import { parseLinkUrl } from "@reintersect/effect/links";
import { DiscordApi, discordMessageUrl } from "@reintersect/effect/services";
import { paragraphNode, textNode } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Option, String } from "effect";
import { toDiscordMessage } from "#chatImport/discord/crawl/toDiscordMessage";
import { noticeLine } from "#connect/chat/standInInbound";
import { contentHash } from "#connect/transform";

interface ConvertedForward {
  readonly quoted: ConvertedMessage;
  readonly attachmentCount: number;
}

const originHref = (guildId: string, { channelId, id }: DiscordApiMessage) =>
  Option.some(discordMessageUrl({ guildId, channelId, messageId: id }));

const embedTitle = ({ embeds }: DiscordApiMessage) =>
  Array.findFirst(embeds, ({ title }) =>
    Option.filter(Option.map(title, String.trim), String.isNonEmpty),
  );

export const discordInboundLines = (guildId: string, wire: DiscordApiMessage) => {
  const originUrl = originHref(guildId, wire);

  return {
    originUrl,
    standIn: noticeLine({
      sentence: Option.match(embedTitle(wire), {
        onNone: () => m.connect_discord_inbound_unshowable(),
        onSome: (title) => m.connect_discord_inbound_embed({ title }),
      }),
      action: m.connect_discord_inbound_open(),
      href: originUrl,
    }),
  } satisfies InboundLines;
};

const bodyOf = ({ content }: ConvertedMessage) =>
  Option.match(content, { onNone: () => [], onSome: (document) => document.content ?? [] });

const forwardBlocks = (
  { quoted, attachmentCount }: ConvertedForward,
  href: Option.Option<string>,
) =>
  Array.match(bodyOf(quoted), {
    onNonEmpty: (body) => [paragraphNode([textNode(m.connect_discord_inbound_forward())]), ...body],
    onEmpty: () =>
      attachmentCount > 0
        ? []
        : [
            noticeLine({
              sentence: m.connect_discord_inbound_forward(),
              action: m.connect_discord_inbound_open(),
              href,
            }),
          ],
  });

const stickerLines = ({ stickerItems }: DiscordApiMessage) =>
  Array.filterMap(stickerItems, ({ name }) =>
    Option.map(Option.liftPredicate(String.trim(name), String.isNonEmpty), (found) =>
      m.connect_discord_inbound_sticker({ name: found }),
    ),
  );

const hidesText = ({ content, messageSnapshots }: DiscordApiMessage) =>
  Array.some(
    [content, ...Array.map(messageSnapshots, ({ message }) => message.content)],
    hasDiscordSpoiler,
  );

const imageEmbeds = (wire: DiscordApiMessage) =>
  // biome-ignore lint/suspicious/noBitwiseOperators: Discord message flags are a bitfield
  wire.flags & DiscordApi.MessageFlags.SuppressEmbeds || hasDiscordSpoiler(wire.content)
    ? []
    : Array.filterMap(wire.embeds, (embed) => {
        if (!Option.exists(embed.type, (type) => type === "gifv" || type === "image")) {
          return Option.none();
        }

        const media = Option.contains(embed.type, "gifv") ? embed.thumbnail : embed.image;

        return Option.map(
          Option.filter(media, ({ url }) => Option.isSome(parseLinkUrl(url))),
          ({ url }) => ({
            pageUrl: embed.url,
            node: {
              type: "image",
              attrs: { src: url, alt: Option.getOrElse(embed.title, () => "") },
            },
          }),
        );
      });

export interface ConvertDiscordWireOptions {
  readonly wire: DiscordApiMessage;
  readonly context: DiscordConvertContext;
  readonly cdnBaseUrl: string;
  readonly guildId: string;
}

export const convertDiscordWire = Effect.fn("connect.discord.convertWire")(function* ({
  wire,
  context,
  cdnBaseUrl,
  guildId,
}: ConvertDiscordWireOptions) {
  const exported = toDiscordMessage(wire, { cdnBaseUrl });
  const href = originHref(guildId, wire);
  const bare = { ...exported, content: "", forwarded: [], stickers: [], poll: null };
  const images = imageEmbeds(wire);
  const content = Array.some(images, ({ pageUrl }) =>
    Option.contains(pageUrl, exported.content.trim()),
  )
    ? ""
    : exported.content;
  const text = yield* convertDiscordMessage({ ...bare, content }, context);
  const forwards = yield* Effect.forEach(exported.forwarded, (forward) =>
    Effect.map(
      convertDiscordMessage({ ...bare, forwarded: [forward] }, context),
      (quoted): ConvertedForward => ({ quoted, attachmentCount: forward.attachments.length }),
    ),
  );
  const poll = yield* Effect.transposeMapOption(Option.fromNullable(exported.poll), (found) =>
    convertDiscordMessage({ ...bare, poll: found }, context),
  );
  const stickers = stickerLines(wire);
  const body = [
    ...bodyOf(text),
    ...Array.map(images, ({ node }) => node),
    ...Array.flatMap(forwards, (forward) => forwardBlocks(forward, href)),
    ...Array.map(stickers, (line) => paragraphNode([textNode(line)])),
    ...Option.match(poll, {
      onNone: () => [],
      onSome: (converted) => [
        ...bodyOf(converted),
        noticeLine({
          sentence: m.connect_discord_inbound_poll(),
          action: m.connect_discord_inbound_vote(),
          href,
        }),
      ],
    }),
    ...(hidesText(wire)
      ? [
          noticeLine({
            sentence: m.connect_discord_inbound_spoiler(),
            action: m.connect_discord_inbound_open(),
            href,
          }),
        ]
      : []),
  ];
  const plainText = Array.join(
    Array.filter(
      [
        text.plainText,
        ...Array.map(forwards, ({ quoted }) => quoted.plainText),
        ...stickers,
        ...Array.map(Option.toArray(poll), (converted) => converted.plainText),
      ],
      String.isNonEmpty,
    ),
    "\n",
  );

  return { body, plainText, hash: contentHash(body) } satisfies ChatConvertedInbound;
});
