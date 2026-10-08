import type { JSONContent } from "@tiptap/core";
import { Array, HashSet, Option, Schema } from "effect";

const MentionIdentitySchema = Schema.Struct({ id: Schema.String, itemType: Schema.String });
const ReferenceIdentitySchema = Schema.Struct({ url: Schema.String });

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
