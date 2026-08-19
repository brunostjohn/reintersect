import type { JSONContent } from "@tiptap/core";
import { Array, HashSet, Match, Option, pipe, Schema } from "effect";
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
