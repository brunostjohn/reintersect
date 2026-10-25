import type { ConnectViewDocumentSchema } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import { m } from "@reintersect/copy/messages";
import { looksLikeQuestion } from "@reintersect/effect/questionGrammar";
import {
  AGENT_BLOCK,
  bulletListNode,
  decodeAgentBlockAttrs,
  decodeQuoteAttrs,
  PollAttrsSchema,
  plainTextFromContent,
  textNode,
  textParagraphNode,
  VideoMomentAttrsSchema,
  VOICE_MEMO,
} from "@reintersect/tiptap/isomorphic";
import { Array, Either, HashSet, Match, Option, Predicate, pipe, Schema, String } from "effect";

type ConnectViewDocument = typeof ConnectViewDocumentSchema.Type;

export const REPLY_SNIPPET_MAX_LENGTH = 140;

export const OPEN_QUESTION_MAX_LENGTH = 280;

const UPLOAD_NODE_TYPES: ReadonlyArray<string | undefined> = ["image", "file", "video"];

const PLACEHOLDER_NODE_TYPES: ReadonlyArray<string | undefined> = [
  "imagePlaceholder",
  "filePlaceholder",
  "mediaPlaceholder",
  "videoPlaceholder",
];

const QUOTE_NODE_TYPES: ReadonlyArray<string | undefined> = ["quote", "blockquote"];

const descendants = (node: JSONContent): ReadonlyArray<JSONContent> => [
  node,
  ...Array.flatMap(node.content ?? [], descendants),
];

const uploadIdOf = (node: JSONContent) =>
  pipe(
    Option.fromNullable(node.attrs?.id),
    Option.filter(Predicate.isString),
    Option.filter(() => Array.contains(UPLOAD_NODE_TYPES, node.type)),
  );

export const uploadIds = (content: JSONContent) =>
  Array.dedupe(Array.filterMap(descendants(content), uploadIdOf));

export const agentBlocks = (content: JSONContent) =>
  Array.filterMap(descendants(content), (node) =>
    node.type === AGENT_BLOCK ? Either.getRight(decodeAgentBlockAttrs(node.attrs)) : Option.none(),
  );

const isBlankParagraph = (node: JSONContent) =>
  node.type === "paragraph" && String.isEmpty(plainTextFromContent(node));

export const isGifBody = (content: JSONContent) =>
  Array.match(
    Array.filter(content.content ?? [], (node) => !isBlankParagraph(node)),
    {
      onEmpty: () => false,
      onNonEmpty: ([only, ...rest]) =>
        rest.length === 0 && only.type === "image" && Option.isNone(uploadIdOf(only)),
    },
  );

const pollSummary = (node: JSONContent) =>
  Option.match(Schema.decodeUnknownOption(PollAttrsSchema)(node.attrs), {
    onNone: () => [],
    onSome: ({ question, options }) => [
      ...Option.toArray(
        Option.map(Option.liftPredicate(question.trim(), String.isNonEmpty), textParagraphNode),
      ),
      ...Array.match(
        Array.filter(
          Array.map(options, ({ label }) => label.trim()),
          String.isNonEmpty,
        ),
        {
          onEmpty: () => [],
          onNonEmpty: (labels) => [bulletListNode(Array.map(labels, (label) => [textNode(label)]))],
        },
      ),
    ],
  });

export interface PublicChatBodyOptions {
  readonly videoIds: HashSet.HashSet<string>;
}

const shownVideoMoment = (node: JSONContent, { videoIds }: PublicChatBodyOptions) =>
  pipe(
    Schema.decodeUnknownOption(VideoMomentAttrsSchema)(node.attrs),
    Option.exists(({ assetId }) => HashSet.has(videoIds, assetId)),
  );

const bodyNodes =
  (options: PublicChatBodyOptions) =>
  (node: JSONContent): ReadonlyArray<JSONContent> =>
    Match.value(node.type).pipe(
      Match.withReturnType<ReadonlyArray<JSONContent>>(),
      Match.when(AGENT_BLOCK, () => []),
      Match.when(VOICE_MEMO, () => [
        textParagraphNode(m.public_links_viewer_stand_in_voice_memo()),
      ]),
      Match.when(
        (type) => Array.contains(PLACEHOLDER_NODE_TYPES, type),
        () => [],
      ),
      Match.when(
        (type) => Array.contains(UPLOAD_NODE_TYPES, type),
        () => (Option.isSome(uploadIdOf(node)) ? [] : [node]),
      ),
      Match.when("poll", () => pollSummary(node)),
      Match.when("videoMoment", () =>
        shownVideoMoment(node, options)
          ? [node]
          : [textNode(m.public_links_viewer_stand_in_video_moment())],
      ),
      Match.orElse(() => [
        Option.match(Option.fromNullable(node.content), {
          onNone: () => node,
          onSome: (children) => ({
            ...node,
            content: Array.flatMap(children, bodyNodes(options)),
          }),
        }),
      ]),
    );

export const publicChatBody = (content: JSONContent, options: PublicChatBodyOptions) =>
  Option.getOrElse(
    Array.head(bodyNodes(options)(content)),
    (): JSONContent => ({ type: "doc", content: [] }),
  );

const BODY_NODE_TYPES: ReadonlyArray<string | undefined> = [
  ...UPLOAD_NODE_TYPES,
  "poll",
  "table",
  "codeBlock",
];

export const hasBody = (content: JSONContent) =>
  String.isNonEmpty(plainTextFromContent(content)) ||
  Array.some(content.content ?? [], ({ type }) => Array.contains(BODY_NODE_TYPES, type));

const withoutQuotes = (body: JSONContent): JSONContent => ({
  ...body,
  content: Array.filter(body.content ?? [], ({ type }) => !Array.contains(QUOTE_NODE_TYPES, type)),
});

const ownWords = (body: JSONContent) => plainTextFromContent(withoutQuotes(body));

export const bodyExcerpt = (body: JSONContent, maxLength: number) =>
  ownWords(body).slice(0, maxLength);

const SENTENCE = /[^.!?\n]+[.!?]*/gu;

const sentencesOf = (text: string) =>
  Array.filter(
    Array.map(text.match(SENTENCE) ?? [], (sentence) => sentence.trim()),
    String.isNonEmpty,
  );

export const questionOnly = (body: JSONContent, maxLength: number) => {
  const sentences = sentencesOf(ownWords(body));

  return Array.match(
    Array.filter(sentences, (sentence) => sentence.endsWith("?")),
    {
      onNonEmpty: (asked) => Array.join(asked, " "),
      onEmpty: () => Option.getOrElse(Array.findFirst(sentences, looksLikeQuestion), () => ""),
    },
  ).slice(0, maxLength);
};

const isDeadReplyQuote = (node: ConnectViewDocument, live: HashSet.HashSet<string>) =>
  node.type === "quote" &&
  Option.exists(
    Either.getRight(decodeQuoteAttrs(node.attrs)),
    ({ source }) => source.kind === "reply" && !HashSet.has(live, source.id),
  );

const quoteStandIn = (): ConnectViewDocument => ({
  type: "blockquote",
  content: [textParagraphNode(m.public_links_viewer_stand_in_quote())],
});

export const withoutDeadQuotes = (
  node: ConnectViewDocument,
  live: HashSet.HashSet<string>,
): ConnectViewDocument => {
  if (isDeadReplyQuote(node, live)) return quoteStandIn();
  if (!Array.isArray(node.content)) return node;

  return {
    ...node,
    content: Array.map(node.content, (child: unknown) =>
      Predicate.isRecord(child) ? withoutDeadQuotes(child, live) : child,
    ),
  };
};
