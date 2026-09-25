import type { JSONContent } from "@tiptap/core";
import { Array, HashSet, Match, Option, pipe, Schema } from "effect";
import { customEmojiAttrsOption, customEmojiShortcode } from "#isomorphic/customEmoji/attrs.ts";
import { standardEmojiCharacter } from "#isomorphic/emoji.ts";
import { externalReferenceText } from "#isomorphic/externalReference/attrs.ts";
import { type MentionAttrs, mentionAttrsOption } from "#isomorphic/mention/attrs.ts";

export type ProjectedSegment =
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "mention"; readonly attrs: MentionAttrs };

const BLOCK_NODE_TYPES = HashSet.fromIterable<string>([
  "paragraph",
  "heading",
  "listItem",
  "blockquote",
  "codeBlock",
]);

const textSegment = (value: string): ProjectedSegment => ({ type: "text", text: value });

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

const projectNode = (node: JSONContent): readonly ProjectedSegment[] =>
  pipe(
    Match.value(node.type ?? ""),
    Match.when("text", () =>
      pipe(
        Schema.decodeUnknownOption(Schema.String)(node.text),
        Option.map(textSegment),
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
    Match.when("externalReference", () => [textSegment(externalReferenceText(node.attrs))]),
    Match.when("emoji", () => Array.fromOption(Option.map(standardEmojiText(node), textSegment))),
    Match.when("customEmoji", () =>
      Array.fromOption(Option.map(customEmojiText(node), textSegment)),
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
    Match.when("codeBlock", () => codeBlockPreview(node)),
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
