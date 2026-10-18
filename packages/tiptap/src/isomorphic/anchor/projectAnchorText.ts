import type { JSONContent } from "@tiptap/core";
import { Array, HashSet, Match, Option, pipe, Schema } from "effect";
import { emojiNodeCharacter } from "#isomorphic/emoji.ts";
import { externalReferenceAnchorText } from "#isomorphic/externalReference/attrs.ts";
import { mentionAttrsOption } from "#isomorphic/mention/attrs.ts";

const ANCHOR_BLOCK_NODE_TYPES = HashSet.fromIterable<string>([
  "paragraph",
  "heading",
  "listItem",
  "blockquote",
  "codeBlock",
]);

const decodeString = Schema.decodeUnknownOption(Schema.String);

const mentionText = (node: JSONContent) =>
  pipe(
    mentionAttrsOption(node.attrs),
    Option.match({
      onNone: () =>
        pipe(
          decodeString(node.attrs?.text),
          Option.getOrElse(() => "mention"),
        ),
      onSome: (attrs) => attrs.text ?? attrs.id,
    }),
  );

const emojiText = (node: JSONContent) =>
  pipe(
    emojiNodeCharacter(node.attrs?.name),
    Option.getOrElse(() => ""),
  );

const projectNode = (node: JSONContent): string =>
  pipe(
    Match.value(node.type ?? ""),
    Match.when("text", () =>
      pipe(
        decodeString(node.text),
        Option.getOrElse(() => ""),
      ),
    ),
    Match.when("mention", () => `@${mentionText(node)}`),
    Match.when("externalReference", () => externalReferenceAnchorText(node.attrs)),
    Match.when("referenceBlock", () => externalReferenceAnchorText(node.attrs, { block: true })),
    Match.when("emoji", () => emojiText(node)),
    Match.when("hardBreak", () => "\n"),
    Match.when("quote", () => ""),
    Match.when("poll", () => ""),
    Match.orElse((type) => {
      const children = pipe(node.content ?? [], Array.map(projectNode), Array.join(""));
      return HashSet.has(ANCHOR_BLOCK_NODE_TYPES, type) ? `${children}\n` : children;
    }),
  );

export const projectAnchorText = (document: JSONContent) => projectNode(document);
