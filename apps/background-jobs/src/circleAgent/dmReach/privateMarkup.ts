import type { ReplyMentionOptions } from "#circleAgent/replyMentions";
import type { TagAttrs } from "#circleAgent/visualReply/index";
import type { PrivateValueDisplay } from "./types.ts";
import { NumberFormatSchema } from "@reintersect/tiptap/isomorphic/blockUi";
import { formatBlockNumber } from "@reintersect/tiptap/isomorphic/blockUiView";
import { Array, Option, pipe, Schema, String } from "effect";
import { mentionTagsAsText } from "#circleAgent/replyMentions";
import { strippedText, tagAttr } from "#circleAgent/visualReply/tags";
import { scrubDashes } from "#voice/scrub";

type MdxAttribute = readonly [string, Option.Option<string>];

const TYPOGRAPHIC_MINUS = /−/gu;

export const asciiMinus = (text: string) => text.replace(TYPOGRAPHIC_MINUS, "-");

const attrValue = (value: string) => String.trim(value.replaceAll('"', "'").replace(/\s+/gu, " "));

export const mdxAttributes = (attributes: ReadonlyArray<MdxAttribute>) =>
  Array.join(
    Array.filterMap(attributes, ([name, value]) =>
      Option.map(value, (shown) => ` ${name}="${attrValue(shown)}"`),
    ),
    "",
  );

export const conversationMention = (id: string) =>
  `<Mention${mdxAttributes([
    ["type", Option.some("conversation")],
    ["id", Option.some(id)],
  ])} />`;

export const presentText = (value: string | null | undefined) =>
  pipe(Option.fromNullable(value), Option.map(String.trim), Option.filter(String.isNonEmpty));

export const markdownLink = (label: string, url: string) =>
  `[${label.replace(/[[\]]/gu, "")}](${url})`;

export const tagText = (mentions: ReplyMentionOptions) => {
  const clean = (raw: string) =>
    Option.liftPredicate(
      scrubDashes(strippedText(mentionTagsAsText(raw, mentions))),
      String.isNonEmpty,
    );

  return {
    clean,
    attr: (attrs: TagAttrs, name: string) => Option.flatMap(tagAttr(attrs, name), clean),
  };
};

export const displayOf = (attrs: TagAttrs) => ({
  format: Option.flatMap(tagAttr(attrs, "format"), Schema.decodeUnknownOption(NumberFormatSchema)),
  unit: tagAttr(attrs, "unit"),
  currency: tagAttr(attrs, "currency"),
});

interface ShownNumberOptions {
  readonly value: number;
  readonly display: PrivateValueDisplay;
  readonly signed: boolean;
}

export const shownNumber = ({ value, display, signed }: ShownNumberOptions) =>
  asciiMinus(
    formatBlockNumber({
      value,
      format: Option.getOrUndefined(display.format),
      unit: Option.getOrUndefined(display.unit),
      currency: Option.getOrUndefined(display.currency),
      density: "full",
      signed,
      hydrated: false,
    }).text,
  );

interface ProjectionOptions {
  readonly title: Option.Option<string>;
  readonly summary: Option.Option<string>;
  readonly body: string;
}

export const projection = ({ title, summary, body }: ProjectionOptions) =>
  Array.join(
    Array.filter(
      [
        Option.match(title, { onNone: () => "", onSome: (shown) => `**${shown}**` }),
        Option.getOrElse(summary, () => ""),
        body,
      ],
      String.isNonEmpty,
    ),
    "\n\n",
  );

const tableRow = (cells: ReadonlyArray<string>) =>
  `| ${Array.join(
    Array.map(cells, (cell) => cell.replaceAll("|", "\\|").replace(/\s+/gu, " ")),
    " | ",
  )} |`;

export const markdownTable = (
  header: ReadonlyArray<string>,
  rows: ReadonlyArray<ReadonlyArray<string>>,
) =>
  Array.join(
    [tableRow(header), tableRow(Array.map(header, () => "---")), ...Array.map(rows, tableRow)],
    "\n",
  );
