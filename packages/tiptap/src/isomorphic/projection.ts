import type { JSONContent } from "@tiptap/core";
import { Array, HashSet, Match, Option, pipe, Schema } from "effect";
import { AGENT_BLOCK } from "#isomorphic/agentBlock/attrs.ts";
import { getLinkHrefs } from "#isomorphic/contentHelpers.ts";
import { customEmojiAttrsOption, customEmojiShortcode } from "#isomorphic/customEmoji/attrs.ts";
import { standardEmojiCharacter } from "#isomorphic/emoji.ts";
import {
  type ExternalReferenceAttrs,
  ExternalReferenceAttrsSchema,
  externalReferenceText,
} from "#isomorphic/externalReference/attrs.ts";
import { INTEGRATION_BLOCK, integrationBlockLines } from "#isomorphic/integrationBlock/attrs.ts";
import { type MentionAttrs, mentionAttrsOption } from "#isomorphic/mention/attrs.ts";
import { pollText } from "#isomorphic/poll/attrs.ts";
import { quoteCaption } from "#isomorphic/quote/attrs.ts";
import { tableRowCells } from "#isomorphic/table/grid.ts";
import { TABLE_TEXT_CELL_SEPARATOR } from "#isomorphic/table/text.ts";
import { VideoMomentAttrsSchema, videoMomentText } from "#isomorphic/video/attrs.ts";

export type ProjectedSegment =
  | { readonly type: "text"; readonly text: string; readonly href?: string }
  | { readonly type: "mention"; readonly attrs: MentionAttrs }
  | { readonly type: "externalReference"; readonly attrs: ExternalReferenceAttrs };

const BLOCK_NODE_TYPES = HashSet.fromIterable<string>([
  "paragraph",
  "heading",
  "listItem",
  "blockquote",
  "codeBlock",
]);

const textSegment = (value: string): ProjectedSegment => ({ type: "text", text: value });

const videoMomentLabel = (node: JSONContent) =>
  pipe(Schema.decodeUnknownOption(VideoMomentAttrsSchema)(node.attrs), Option.map(videoMomentText));

const mentionFallbackLabel = (node: JSONContent) =>
  pipe(
    Schema.decodeUnknownOption(Schema.String)(node.attrs?.text),
    Option.getOrElse(() => "mention"),
  );

const standardEmojiText = (node: JSONContent) =>
  pipe(
    Schema.decodeUnknownOption(Schema.NonEmptyString)(node.attrs?.name),
    Option.map((name) =>
      Option.getOrElse(standardEmojiCharacter(name), () => customEmojiShortcode(name)),
    ),
  );

const customEmojiText = (node: JSONContent) =>
  Option.map(customEmojiAttrsOption(node.attrs), ({ name }) => customEmojiShortcode(name));

interface TableLinesOptions<Segment> {
  readonly table: JSONContent;
  readonly cell: (cell: JSONContent) => readonly Segment[];
  readonly text: (value: string) => Segment;
}

const joinSegmentGroups = <Segment>(
  groups: ReadonlyArray<readonly Segment[]>,
  separator: Segment,
) => Array.flatten(Array.intersperse(groups, [separator]));

const tableLines = <Segment>({ table, cell, text }: TableLinesOptions<Segment>) =>
  Array.flatMap(tableRowCells(table), (cells) => [
    ...joinSegmentGroups(Array.map(cells, cell), text(TABLE_TEXT_CELL_SEPARATOR)),
    text("\n"),
  ]);

const QUOTE_LINE_PREFIX = "> ";

type QuotedStep = readonly [atLineStart: boolean, segments: readonly ProjectedSegment[]];

const prefixQuotedText = (atLineStart: boolean, text: string): QuotedStep => {
  const lines = text.split("\n");
  const prefixed = lines.map((line, index) => {
    const startsLine = index > 0 || atLineStart;

    if (index === lines.length - 1 && line === "") return "";
    return `${startsLine ? QUOTE_LINE_PREFIX : ""}${line}`;
  });

  return [
    lines.at(-1) === "" && (lines.length > 1 || atLineStart),
    [textSegment(prefixed.join("\n"))],
  ];
};

const prefixQuotedSegments = (segments: readonly ProjectedSegment[]) =>
  pipe(
    Array.mapAccum(
      segments,
      true,
      (atLineStart, segment): QuotedStep =>
        segment.type !== "text"
          ? [false, atLineStart ? [textSegment(QUOTE_LINE_PREFIX), segment] : [segment]]
          : pipe(
              prefixQuotedText(atLineStart, segment.text),
              ([next, quoted]): QuotedStep => [
                next,
                segment.href === undefined
                  ? quoted
                  : Array.map(quoted, (part) => ({ ...part, href: segment.href })),
              ],
            ),
    ),
    ([, prefixed]) => Array.flatten(prefixed),
  );

const projectNode = (node: JSONContent): readonly ProjectedSegment[] =>
  pipe(
    Match.value(node.type ?? ""),
    Match.when("text", () =>
      pipe(
        Schema.decodeUnknownOption(Schema.String)(node.text),
        Option.map((text) => ({
          ...textSegment(text),
          ...Option.match(Array.head(getLinkHrefs(node)), {
            onNone: () => ({}),
            onSome: (href) => ({ href }),
          }),
        })),
        Array.fromOption,
      ),
    ),
    Match.when("mention", () =>
      pipe(
        mentionAttrsOption(node.attrs),
        Option.match({
          onNone: () => [textSegment(`@${mentionFallbackLabel(node)}`)],
          onSome: (attrs): readonly ProjectedSegment[] => [{ type: "mention", attrs }],
        }),
      ),
    ),
    Match.when("hardBreak", () => [textSegment("\n")]),
    Match.when(Match.is("externalReference", "referenceBlock"), () =>
      pipe(
        Schema.decodeUnknownOption(ExternalReferenceAttrsSchema)(node.attrs),
        Option.match({
          onNone: (): readonly ProjectedSegment[] => [],
          onSome: (attrs): readonly ProjectedSegment[] => [
            { type: "externalReference", attrs },
            ...(node.type === "referenceBlock" ? [textSegment("\n")] : []),
          ],
        }),
      ),
    ),
    Match.when("emoji", () => Array.fromOption(Option.map(standardEmojiText(node), textSegment))),
    Match.when("customEmoji", () =>
      Array.fromOption(Option.map(customEmojiText(node), textSegment)),
    ),
    Match.when("quote", () =>
      prefixQuotedSegments([
        textSegment(`${quoteCaption(node.attrs)}\n`),
        ...pipe(node.content ?? [], Array.flatMap(projectNode)),
      ]),
    ),
    Match.when(AGENT_BLOCK, (): readonly ProjectedSegment[] => []),
    Match.when(INTEGRATION_BLOCK, () =>
      Array.map(integrationBlockLines(node.attrs), (line) => textSegment(`${line}\n`)),
    ),
    Match.when("poll", () => [textSegment(`${pollText(node.attrs)}\n`)]),
    Match.when("videoMoment", () =>
      pipe(videoMomentLabel(node), Option.map(textSegment), Array.fromOption),
    ),
    Match.when("table", () =>
      tableLines({
        table: node,
        text: textSegment,
        cell: (cell) =>
          joinSegmentGroups(
            Array.map(cell.content ?? [], (paragraph) =>
              Array.flatMap(paragraph.content ?? [], (child) =>
                child.type === "hardBreak" ? [textSegment(" ")] : projectNode(child),
              ),
            ),
            textSegment(" "),
          ),
      }),
    ),
    Match.orElse((type) => [
      ...Array.filterMap([type], (nodeType) =>
        nodeType === "listItem" ? Option.some(textSegment("- ")) : Option.none(),
      ),
      ...pipe(node.content ?? [], Array.flatMap(projectNode)),
      ...Array.filterMap([type], (nodeType) =>
        HashSet.has(BLOCK_NODE_TYPES, nodeType) ? Option.some(textSegment("\n")) : Option.none(),
      ),
    ]),
  );

export const projectDocumentSegments = (document: JSONContent) => projectNode(document);

export interface PreviewSegmentMarks {
  readonly bold: boolean;
  readonly italic: boolean;
  readonly strike: boolean;
  readonly code: boolean;
}

export type PreviewSegment =
  | { readonly type: "text"; readonly text: string; readonly marks: PreviewSegmentMarks }
  | { readonly type: "mention"; readonly attrs: MentionAttrs };

const PLAIN_MARKS: PreviewSegmentMarks = { bold: false, italic: false, strike: false, code: false };

const previewText = (text: string, marks: PreviewSegmentMarks = PLAIN_MARKS): PreviewSegment => ({
  type: "text",
  text,
  marks,
});

const previewMarks = (node: JSONContent, forceBold: boolean): PreviewSegmentMarks => {
  const names = HashSet.fromIterable(
    Array.filterMap(node.marks ?? [], (mark) => Option.fromNullable(mark.type)),
  );

  return {
    bold: forceBold || HashSet.has(names, "bold"),
    italic: HashSet.has(names, "italic"),
    strike: HashSet.has(names, "strike"),
    code: HashSet.has(names, "code"),
  };
};

const codeBlockPreview = (node: JSONContent): readonly PreviewSegment[] => {
  const firstLine = pipe(
    node.content ?? [],
    Array.filterMap((child) => Schema.decodeUnknownOption(Schema.String)(child.text)),
    Array.join(""),
    (text) => text.split("\n")[0] ?? "",
  );

  if (firstLine === "") return [previewText("\n")];

  return [previewText(firstLine, { ...PLAIN_MARKS, code: true }), previewText("…\n")];
};

const projectPreviewNode = (node: JSONContent, bold: boolean): readonly PreviewSegment[] =>
  pipe(
    Match.value(node.type ?? ""),
    Match.when("text", () =>
      pipe(
        Schema.decodeUnknownOption(Schema.String)(node.text),
        Option.map((value) => previewText(value, previewMarks(node, bold))),
        Array.fromOption,
      ),
    ),
    Match.when("mention", () =>
      pipe(
        mentionAttrsOption(node.attrs),
        Option.match({
          onNone: () => [previewText(`@${mentionFallbackLabel(node)}`)],
          onSome: (attrs): readonly PreviewSegment[] => [{ type: "mention", attrs }],
        }),
      ),
    ),
    Match.when("hardBreak", () => [previewText("\n")]),
    Match.when("externalReference", () => [previewText(externalReferenceText(node.attrs))]),
    Match.when("referenceBlock", () => [previewText(`${externalReferenceText(node.attrs)}\n`)]),
    Match.when(AGENT_BLOCK, (): readonly PreviewSegment[] => []),
    Match.when(INTEGRATION_BLOCK, () =>
      Array.map(integrationBlockLines(node.attrs), (line) => previewText(`${line}\n`)),
    ),
    Match.when("poll", () => [previewText(`${pollText(node.attrs)}\n`)]),
    Match.when("videoMoment", () =>
      pipe(
        videoMomentLabel(node),
        Option.map((text) => previewText(text)),
        Array.fromOption,
      ),
    ),
    Match.when("codeBlock", () => codeBlockPreview(node)),
    Match.when("quote", (): readonly PreviewSegment[] => []),
    Match.when("table", () =>
      tableLines({
        table: node,
        text: previewText,
        cell: (cell) =>
          joinSegmentGroups(
            Array.map(cell.content ?? [], (paragraph) =>
              Array.flatMap(paragraph.content ?? [], (child) =>
                child.type === "hardBreak"
                  ? [previewText(" ")]
                  : projectPreviewNode(child, bold || cell.type === "tableHeader"),
              ),
            ),
            previewText(" "),
          ),
      }),
    ),
    Match.when("heading", () => [
      ...pipe(
        node.content ?? [],
        Array.flatMap((child) => projectPreviewNode(child, true)),
      ),
      previewText("\n"),
    ]),
    Match.when("listItem", () => [
      previewText("· "),
      ...pipe(
        node.content ?? [],
        Array.flatMap((child) => projectPreviewNode(child, bold)),
      ),
      previewText("\n"),
    ]),
    Match.orElse((type) => [
      ...pipe(
        node.content ?? [],
        Array.flatMap((child) => projectPreviewNode(child, bold)),
      ),
      ...(HashSet.has(BLOCK_NODE_TYPES, type) ? [previewText("\n")] : []),
    ]),
  );

export const projectPreviewSegments = (document: JSONContent): readonly PreviewSegment[] =>
  projectPreviewNode(document, false);
