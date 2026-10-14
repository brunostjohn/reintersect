import type { JSONContent } from "@tiptap/core";
import { m } from "@reintersect/copy/messages";
import {
  ExternalReferenceAttrsSchema,
  mentionAttrsOption,
  paragraphNode,
  REINTERSECT_MENTION_TEXT,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { Match, Option, Schema } from "effect";
import {
  isNodeOf,
  linkedText,
  rewriteNodes,
  stringAttr,
  webUrlAttr,
} from "#connect/chat/standInNodes";

const NAMED_MENTION_TYPES: ReadonlyArray<string> = ["person", "reintersect"];

const SCOPED_MENTION_TYPES: ReadonlyArray<string> = ["post", "circle", "agentConversation"];

const REINTERSECT_PROVIDER = "reintersect";

const fallbackName = (itemType: string) =>
  itemType === "reintersect" ? REINTERSECT_MENTION_TEXT : m.connect_chat_stand_in_someone();

const namedMention = (node: JSONContent) =>
  Option.map(mentionAttrsOption(node.attrs), ({ itemType }) =>
    isNodeOf(NAMED_MENTION_TYPES)(itemType) && Option.isNone(stringAttr(node.attrs, "text"))
      ? [{ ...node, attrs: { ...node.attrs, text: fallbackName(itemType) } }]
      : [node],
  );

const unreadableMention = (node: JSONContent) =>
  Option.match(Option.filter(stringAttr(node.attrs, "itemType"), isNodeOf(SCOPED_MENTION_TYPES)), {
    onSome: () => [node],
    onNone: () => [
      textNode(
        `@${Option.getOrElse(stringAttr(node.attrs, "text"), m.connect_chat_stand_in_someone)}`,
        node.marks,
      ),
    ],
  });

const repairedMention = (node: JSONContent) =>
  Option.getOrElse(namedMention(node), () => unreadableMention(node));

const isReadableReference = ({ attrs }: JSONContent) =>
  Option.isSome(Schema.decodeUnknownOption(ExternalReferenceAttrsSchema)(attrs)) ||
  Option.contains(stringAttr(attrs, "provider"), REINTERSECT_PROVIDER);

const referenceLink = (node: JSONContent) =>
  Option.map(webUrlAttr(node.attrs, "url"), (url) =>
    linkedText(
      Option.getOrElse(stringAttr(node.attrs, "title"), () => url),
      url,
    ),
  );

const repairedReference = (node: JSONContent, block: boolean) =>
  isReadableReference(node)
    ? [node]
    : Option.match(referenceLink(node), {
        onNone: () => [node],
        onSome: (link) => [block ? paragraphNode([link]) : link],
      });

export const repairBeforeSanitize = (document: JSONContent) =>
  rewriteNodes(document, (node) =>
    Match.value(node.type).pipe(
      Match.withReturnType<Option.Option<ReadonlyArray<JSONContent>>>(),
      Match.when("mention", () => Option.some(repairedMention(node))),
      Match.when("externalReference", () => Option.some(repairedReference(node, false))),
      Match.when("referenceBlock", () => Option.some(repairedReference(node, true))),
      Match.orElse(() => Option.none()),
    ),
  );
