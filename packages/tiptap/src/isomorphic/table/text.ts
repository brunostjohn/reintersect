import type { JSONContent } from "@tiptap/core";
import { Array, Match, Option, pipe, Schema } from "effect";
import { customEmojiAttrsOption, customEmojiShortcode } from "#isomorphic/customEmoji/attrs.ts";
import { standardEmojiCharacter } from "#isomorphic/emoji.ts";
import { externalReferenceText } from "#isomorphic/externalReference/attrs.ts";
import { VideoMomentAttrsSchema, videoMomentText } from "#isomorphic/video/attrs.ts";
import { tableGrid, tableRowCells } from "./grid.ts";

export const TABLE_TEXT_CELL_SEPARATOR = " | ";

const decodeString = Schema.decodeUnknownOption(Schema.String);

const mentionLabel = (node: JSONContent) =>
  pipe(
    decodeString(node.attrs?.text),
    Option.orElse(() => decodeString(node.attrs?.id)),
    Option.getOrElse(() => ""),
  );

const emojiText = (node: JSONContent) =>
  pipe(
    Schema.decodeUnknownOption(Schema.NonEmptyString)(node.attrs?.name),
    Option.map((name) =>
      Option.getOrElse(standardEmojiCharacter(name), () => customEmojiShortcode(name)),
    ),
    Option.getOrElse(() => ""),
  );

export const tableInlineText = (node: JSONContent): string =>
  pipe(
    Match.value(node.type ?? ""),
    Match.when("text", () => Option.getOrElse(decodeString(node.text), () => "")),
    Match.when("hardBreak", () => "\n"),
    Match.when("mention", () => `@${mentionLabel(node)}`),
    Match.when("externalReference", () => externalReferenceText(node.attrs)),
    Match.when("emoji", () => emojiText(node)),
    Match.when("customEmoji", () =>
      Option.match(customEmojiAttrsOption(node.attrs), {
        onNone: () => "",
        onSome: ({ name }) => customEmojiShortcode(name),
      }),
    ),
    Match.when("videoMoment", () =>
      pipe(
        Schema.decodeUnknownOption(VideoMomentAttrsSchema)(node.attrs),
        Option.match({ onNone: () => "", onSome: videoMomentText }),
      ),
    ),
    Match.orElse(() => Array.join(Array.map(node.content ?? [], tableInlineText), "")),
  );

export const tableCellText = (cell: JSONContent) =>
  pipe(Array.map(cell.content ?? [], tableInlineText), Array.join(" "), (text) =>
    text.replace(/\s+/g, " ").trim(),
  );

export const tableRows = (table: JSONContent) =>
  Array.map(tableGrid(table), (row) =>
    Array.map(row, (slot) => Option.match(slot, { onNone: () => "", onSome: tableCellText })),
  );

export const tableToPlainText = (table: JSONContent) =>
  pipe(
    tableRowCells(table),
    Array.map((cells) => Array.join(Array.map(cells, tableCellText), TABLE_TEXT_CELL_SEPARATOR)),
    Array.join("\n"),
  );
