import type { JSONContent } from "@tiptap/core";
import { Array, HashSet, Option, Schema } from "effect";

const MentionIdentitySchema = Schema.Struct({ id: Schema.String, itemType: Schema.String });
const ReferenceIdentitySchema = Schema.Struct({ url: Schema.String });
const LinkIdentitySchema = Schema.Struct({ href: Schema.String });

const linkHref = (mark: NonNullable<JSONContent["marks"]>[number]) =>
  mark.type === "link"
    ? Schema.decodeUnknownOption(LinkIdentitySchema)(mark.attrs).pipe(
        Option.map(({ href }) => href),
      )
    : Option.none<string>();

const sourceLinkHrefs = (node: JSONContent): ReadonlyArray<string> => [
  ...Array.filterMap(node.marks ?? [], linkHref),
  ...Array.flatMap(node.content ?? [], sourceLinkHrefs),
];

export const normalizeQuoteLinksToSource = (quote: JSONContent, sourceContent: JSONContent) => {
  const permitted = HashSet.fromIterable(sourceLinkHrefs(sourceContent));
  const normalize = (node: JSONContent): JSONContent => {
    const marks = node.marks
      ? Array.filter(
          node.marks,
          (mark) =>
            mark.type !== "link" ||
            Option.exists(linkHref(mark), (href) => HashSet.has(permitted, href)),
        )
      : undefined;
    const content = node.content ? Array.map(node.content, normalize) : undefined;

    if (
      marks?.length === node.marks?.length &&
      Array.every(content ?? [], (child, index) => child === node.content?.[index])
    )
      return node;

    return {
      ...node,
      ...(marks ? { marks } : {}),
      ...(content ? { content } : {}),
    };
  };

  return normalize(quote);
};

const mentionIdentities = (node: JSONContent): readonly string[] => [
  ...(node.type === "mention"
    ? Array.fromOption(
        Schema.decodeUnknownOption(MentionIdentitySchema)(node.attrs).pipe(
          Option.map(({ id, itemType }) => `${itemType}:${id}`),
        ),
      )
    : []),
  ...Array.flatMap(node.content ?? [], mentionIdentities),
];

const referenceIdentities = (node: JSONContent): readonly string[] => [
  ...(node.type === "externalReference"
    ? Array.fromOption(
        Schema.decodeUnknownOption(ReferenceIdentitySchema)(node.attrs).pipe(
          Option.map(({ url }) => url),
        ),
      )
    : []),
  ...Array.flatMap(node.content ?? [], referenceIdentities),
];

export const embedsOnlySourceNodes = (quote: JSONContent, sourceContent: JSONContent) => {
  const sourceMentions = HashSet.fromIterable(mentionIdentities(sourceContent));
  const sourceReferences = HashSet.fromIterable(referenceIdentities(sourceContent));

  return (
    Array.every(mentionIdentities(quote), (key) => HashSet.has(sourceMentions, key)) &&
    Array.every(referenceIdentities(quote), (key) => HashSet.has(sourceReferences, key))
  );
};
