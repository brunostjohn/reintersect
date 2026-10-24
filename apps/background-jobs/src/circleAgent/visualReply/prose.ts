import type { JSONContent } from "@tiptap/core";
import type { CircleAgentReplyRoom, CircleAgentUsableEmoji } from "#circleAgent/contextTypes";
import { appUrl } from "@reintersect/effect/utils";
import {
  documentNode,
  ExternalReferenceAttrsSchema,
  paragraphNode,
  parseReferenceUrl,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import {
  mapDocumentText,
  markdownToDocument,
  resolveEmojiShortcodes,
} from "@reintersect/tiptap/server";
import { Array, Effect, Option, Predicate, pipe, Schema, String } from "effect";
import { markMentionTags, withReplyMentions } from "#circleAgent/replyMentions";
import { scrubDashes } from "#voice/scrub";

export const APP_ORIGINS = [appUrl];

export const HARD_BREAK: JSONContent = { type: "hardBreak" };

const PARAGRAPH_BREAK = /\n[ \t]*\n/;

export const plainTextBlocks = (text: string) =>
  Array.match(
    pipe(
      String.split(text, "\n"),
      Array.map(String.trimEnd),
      Array.filter(String.isNonEmpty),
      Array.map((line) => textNode(line)),
    ),
    {
      onEmpty: () => [],
      onNonEmpty: (lines) => [paragraphNode(Array.intersperse(lines, HARD_BREAK))],
    },
  );

const plainTextParagraphs = (text: string) =>
  Array.flatMap(String.split(text, PARAGRAPH_BREAK), plainTextBlocks);

const citationOf = (node: JSONContent) =>
  pipe(
    Array.findFirst(node.marks ?? [], (mark) => mark.type === "link"),
    Option.flatMap((mark) => Option.fromNullable(mark.attrs?.href)),
    Option.filter(Predicate.isString),
    Option.flatMap((href) =>
      Option.fromNullable(parseReferenceUrl(href, { appOrigins: APP_ORIGINS })),
    ),
    Option.filter((attrs) => attrs.provider === "reintersect"),
    Option.flatMap(Schema.decodeUnknownOption(ExternalReferenceAttrsSchema)),
  );

const isSameCitation = (left: JSONContent, right: JSONContent) =>
  left.type === "externalReference" &&
  right.type === "externalReference" &&
  left.attrs?.url === right.attrs?.url;

const citeNode = (node: JSONContent): JSONContent =>
  node.type === "text"
    ? Option.match(citationOf(node), {
        onNone: () => node,
        onSome: (attrs) => ({ type: "externalReference", attrs }),
      })
    : withCitations(node);

const withCitations = (node: JSONContent): JSONContent =>
  node.content === undefined
    ? node
    : {
        ...node,
        content: Array.dedupeAdjacentWith(Array.map(node.content, citeNode), isSameCitation),
      };

const customEmojiByName = (usable: ReadonlyArray<CircleAgentUsableEmoji>) =>
  new Map(
    Array.flatMap(usable, ({ id, name, aliases }) =>
      Array.map([name, ...aliases], (key) => [String.toLowerCase(key), { id, name }] as const),
    ),
  );

const voicedBlocks = (content: ReadonlyArray<JSONContent>, room: CircleAgentReplyRoom) => {
  const withEmoji = resolveEmojiShortcodes({
    document: documentNode(content),
    customEmoji: customEmojiByName(room.usableEmoji),
  });
  const scrubbed = mapDocumentText({
    document: withReplyMentions(withEmoji, room),
    transform: scrubDashes,
  });

  return scrubbed.content ?? [];
};

export const markdownBlocks = (markdown: string, room: CircleAgentReplyRoom) => {
  const marked = markMentionTags(markdown, room);

  return markdownToDocument({ markdown: marked, type: "comments" }).pipe(
    Effect.map((document) => withCitations(document).content ?? []),
    Effect.catchTag("MarkdownDocumentError", () => Effect.succeed(plainTextParagraphs(marked))),
    Effect.map((blocks) => voicedBlocks(blocks, room)),
  );
};
