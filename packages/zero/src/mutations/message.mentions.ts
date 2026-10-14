import type { JSONContent } from "@tiptap/core";
import { isQuoteNode, mentionAttrsOption } from "@reintersect/tiptap/isomorphic";
import { Array, Option, pipe, String } from "effect";

const outsidePairMention = (node: JSONContent, pairMemberIds: ReadonlyArray<string>) =>
  pipe(
    mentionAttrsOption(node.attrs),
    Option.filter(
      (attrs) => attrs.itemType === "person" && !Array.contains(pairMemberIds, attrs.id),
    ),
  );

const outsidePairLabel = (node: JSONContent, pairMemberIds: ReadonlyArray<string>) =>
  Option.map(outsidePairMention(node, pairMemberIds), ({ text }) =>
    pipe(Option.fromNullable(text), Option.filter(String.isNonEmpty)),
  );

const scopeNode = (
  node: JSONContent,
  pairMemberIds: ReadonlyArray<string>,
): Option.Option<JSONContent> => {
  if (node.type === "mention") {
    return Option.match(outsidePairLabel(node, pairMemberIds), {
      onNone: () => Option.some(node),
      onSome: Option.map((text): JSONContent => ({ type: "text", text: `@${text}` })),
    });
  }

  if (node.content === undefined || isQuoteNode(node)) return Option.some(node);

  return Option.some({
    ...node,
    content: Array.filterMap(node.content, (child) => scopeNode(child, pairMemberIds)),
  });
};

export const scopeDirectMessageMentions = (
  content: JSONContent,
  pairMemberIds: ReadonlyArray<string>,
) => Option.getOrElse(scopeNode(content, pairMemberIds), () => content);

const outsidePairIds = (
  node: JSONContent,
  pairMemberIds: ReadonlyArray<string>,
): ReadonlyArray<string> => {
  if (node.type === "mention") {
    return Option.toArray(Option.map(outsidePairMention(node, pairMemberIds), ({ id }) => id));
  }

  if (node.content === undefined || isQuoteNode(node)) return [];

  return Array.flatMap(node.content, (child) => outsidePairIds(child, pairMemberIds));
};

export const outsidePairMentionIds = (content: JSONContent, pairMemberIds: ReadonlyArray<string>) =>
  Array.dedupe(outsidePairIds(content, pairMemberIds));
