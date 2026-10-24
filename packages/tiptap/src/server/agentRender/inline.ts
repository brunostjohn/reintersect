import type { JSONContent } from "@tiptap/core";
import type { RenderContext } from "./types.ts";
import { Array, Equal, Match, Option, pipe, Schema } from "effect";
import { serializeAgentMention } from "#isomorphic/index.ts";
import { assetRefTag } from "./assets.ts";
import { referenceTag } from "./references.ts";
import { userText } from "./tags.ts";

const FORMAT_MARKS = ["bold", "italic", "strike", "code"] as const;

type FormatMark = (typeof FORMAT_MARKS)[number];

const DELIMITERS = {
  bold: "**",
  italic: "_",
  strike: "~~",
  code: "`",
} satisfies Record<FormatMark, string>;

const ESCAPED_CODE_DELIMITER = "``";

const INLINE_NODE_TYPES: ReadonlySet<string> = new Set([
  "text",
  "hardBreak",
  "mention",
  "emoji",
  "customEmoji",
  "externalReference",
  "videoMoment",
]);

interface InlinePiece {
  readonly text: string;
  readonly formats: ReadonlyArray<FormatMark>;
}

const EMPTY_PIECE: InlinePiece = { text: "", formats: [] };

const LinkAttrs = Schema.Struct({ href: Schema.String });

const MentionAttrs = Schema.Struct({ itemType: Schema.String, id: Schema.String });

const MentionLabelAttrs = Schema.Struct({ text: Schema.String });

const EmojiAttrs = Schema.Struct({ name: Schema.String });

export const isInlineNode = (node: JSONContent) => INLINE_NODE_TYPES.has(node.type ?? "");

const mentionToken = (attrs: unknown) => {
  const label = Option.map(
    Schema.decodeUnknownOption(MentionLabelAttrs)(attrs),
    ({ text }) => text,
  );

  return pipe(
    Schema.decodeUnknownOption(MentionAttrs)(attrs),
    Option.flatMap(({ itemType, id }) =>
      pipe(
        Option.fromNullable(
          serializeAgentMention({ itemType, id, label: Option.getOrUndefined(label) }),
        ),
        Option.orElse(() =>
          Option.map(
            Option.filter(label, (text) => itemType === "app" && text.length > 0),
            (text) => `@${text}`,
          ),
        ),
      ),
    ),
    Option.orElse(() => label),
    Option.getOrElse(() => ""),
  );
};

const emojiToken = (attrs: unknown) =>
  Option.match(Schema.decodeUnknownOption(EmojiAttrs)(attrs), {
    onNone: () => "",
    onSome: ({ name }) => `:${name}:`,
  });

const renderInlineNode = (node: JSONContent, ctx: RenderContext): string =>
  Match.value(node.type ?? "").pipe(
    Match.when("text", () => userText(ctx, node.text ?? "")),
    Match.when("hardBreak", () => "\n"),
    Match.when("mention", () => userText(ctx, mentionToken(node.attrs))),
    Match.whenOr("emoji", "customEmoji", () => emojiToken(node.attrs)),
    Match.when("externalReference", () => referenceTag(node.attrs, ctx)),
    Match.when("videoMoment", () => assetRefTag(node.attrs)),
    Match.orElse(() => renderInline(node.content ?? [], ctx)),
  );

const hasMark = (node: JSONContent, type: string) =>
  Array.some(node.marks ?? [], (mark) => mark.type === type);

const linkHref = (node: JSONContent) =>
  pipe(
    Array.findFirst(node.marks ?? [], (mark) => mark.type === "link"),
    Option.flatMap((mark) => Schema.decodeUnknownOption(LinkAttrs)(mark.attrs)),
    Option.map(({ href }) => href),
  );

const pieceOf = (node: JSONContent, ctx: RenderContext): InlinePiece => {
  const text = renderInlineNode(node, ctx);
  const formattable = node.type === "text" && text.trim().length > 0;

  return {
    text,
    formats: formattable ? Array.filter(FORMAT_MARKS, (mark) => hasMark(node, mark)) : [],
  };
};

const codeDelimiter = (pieces: ReadonlyArray<InlinePiece>) =>
  Array.some(pieces, ({ text, formats }) => formats.includes("code") && text.includes("`"))
    ? ESCAPED_CODE_DELIMITER
    : DELIMITERS.code;

const firstDifference = (left: ReadonlyArray<FormatMark>, right: ReadonlyArray<FormatMark>) =>
  pipe(
    Array.findFirstIndex(FORMAT_MARKS, (mark) => left.includes(mark) !== right.includes(mark)),
    Option.getOrElse(() => FORMAT_MARKS.length),
  );

const appendBeforeTrailingSpace = (text: string, insert: string) => {
  const body = text.trimEnd();

  return `${body}${insert}${text.slice(body.length)}`;
};

const insertAfterLeadingSpace = (text: string, insert: string) => {
  const body = text.trimStart();

  return `${text.slice(0, text.length - body.length)}${insert}${body}`;
};

const renderFormatted = (pieces: ReadonlyArray<InlinePiece>) => {
  const code = codeDelimiter(pieces);
  const delimiters = (formats: ReadonlyArray<FormatMark>, from: number) =>
    pipe(
      FORMAT_MARKS,
      Array.filter((mark, index) => index >= from && formats.includes(mark)),
      Array.map((mark) => (mark === "code" ? code : DELIMITERS[mark])),
    );
  const closing = (formats: ReadonlyArray<FormatMark>, from: number) =>
    Array.join(Array.reverse(delimiters(formats, from)), "");
  const opening = (formats: ReadonlyArray<FormatMark>, from: number) =>
    Array.join(delimiters(formats, from), "");

  const last = Array.reduce(pieces, EMPTY_PIECE, (run, piece) => {
    const from = firstDifference(run.formats, piece.formats);

    return {
      text: `${appendBeforeTrailingSpace(run.text, closing(run.formats, from))}${insertAfterLeadingSpace(piece.text, opening(piece.formats, from))}`,
      formats: piece.formats,
    };
  });

  return appendBeforeTrailingSpace(last.text, closing(last.formats, 0));
};

const sameLink = (left: JSONContent, right: JSONContent) =>
  Equal.equals(linkHref(left), linkHref(right));

const renderLinkRun = (nodes: Array.NonEmptyReadonlyArray<JSONContent>, ctx: RenderContext) => {
  const label = renderFormatted(Array.map(nodes, (node) => pieceOf(node, ctx)));

  return Option.match(linkHref(Array.headNonEmpty(nodes)), {
    onNone: () => label,
    onSome: (href) => (label === href ? href : `[${label}](${href})`),
  });
};

export const renderInline = (nodes: ReadonlyArray<JSONContent>, ctx: RenderContext): string =>
  Array.match(nodes, {
    onEmpty: () => "",
    onNonEmpty: (all) =>
      Array.join(
        Array.map(Array.groupWith(all, sameLink), (run) => renderLinkRun(run, ctx)),
        "",
      ),
  });
