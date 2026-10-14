import type { CustomEmojiAdapter } from "@reintersect/tiptap-svelte";
import type { CustomEmojiPageRow } from "@reintersect/zero";
import { EmojiColourMapSchema } from "@reintersect/effect/emojiColours";
import { Array, Option, Order, Schema } from "effect";
import { buildEmojiSrcset } from "$lib/attachments/imageSources";

export const customEmojiPageOrder = Order.combine(
  Order.mapInput(Order.number, (row: CustomEmojiPageRow) => row.createdAt),
  Order.mapInput(Order.string, (row: CustomEmojiPageRow) => row.id),
);

export const toCustomEmojiRecord = (
  row: CustomEmojiPageRow,
  resolveImage: CustomEmojiAdapter["imageResolver"],
) => ({
  id: row.id,
  name: row.name,
  aliases: Array.map(row.aliases, ({ name }) => name),
  teamId: row.teamId ?? null,
  src: resolveImage(row.image),
  srcset: buildEmojiSrcset({ image: row.image, imageTransformedAt: row.imageTransformedAt }),
  animated: row.imageAnimated ?? false,
  colourMap: Option.getOrNull(Schema.decodeUnknownOption(EmojiColourMapSchema)(row.colourMap)),
  meaning: row.meaning ?? null,
  caption: row.caption ?? null,
  addedByMemberId: row.addedByMemberId ?? null,
  createdAt: row.createdAt,
  deletedAt: row.deletedAt ?? null,
});
