import type { JSONContent } from "@tiptap/core";
import type {
  CircleAgentContext,
  CircleAgentReplyRoom,
  CircleAgentUsableEmoji,
} from "./contextTypes";
import type {
  AgentReplyDocumentOptions,
  MemoryLineEnding,
  ReplyActionEntry,
} from "./replyTypes.ts";
import { appUrl } from "@reintersect/effect/utils";
import {
  documentNode,
  ExternalReferenceAttrsSchema,
  isSafeLinkHref,
  makeAgentBlockNode,
  makeIntegrationBlockNode,
  paragraphNode,
  parseExternalReferenceUrl,
  parseReferenceUrl,
  textNode,
  textParagraphNode,
} from "@reintersect/tiptap/isomorphic";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import {
  mapDocumentText,
  markdownToDocument,
  resolveEmojiShortcodes,
} from "@reintersect/tiptap/server";
import { Array, Effect, Match, Option, Predicate, pipe, Schema, String } from "effect";
import { scrubDashes } from "#voice/scrub";
import {
  actionFailedLine,
  actionSucceededLine,
  actionUnknownLine,
  forgotLine,
  memoryChangeFailedLine,
  pairForgotLine,
  pairRememberedLine,
  rememberedLine,
  toolkitDisplayName,
  UNKNOWN_TOOLKIT_NAME,
} from "./copy.ts";
import { markMentionTags, mentionTagsAsText, withReplyMentions } from "./replyMentions.ts";
import { EmptyAgentReplyError, InvalidAgentReplyError, ReplyFooterEntry } from "./replyTypes.ts";

const APP_ORIGINS = [appUrl];
const HARD_BREAK: JSONContent = { type: "hardBreak" };
const EMPTY_ROOM: CircleAgentReplyRoom = { usableEmoji: [], roster: [], askerMemberId: "" };

export const circleAgentReplyRoom = ({
  emoji,
  roster,
  member,
}: Pick<CircleAgentContext, "emoji" | "roster" | "member">) => ({
  usableEmoji: emoji.usable,
  roster: roster.members,
  askerMemberId: member.memberId,
});

const isVisibleText = (value: string) => String.isNonEmpty(String.trim(value));

const plainTextBlocks = (text: string) =>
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

const markdownBlocks = (markdown: string, room: CircleAgentReplyRoom) => {
  const marked = markMentionTags(markdown, room);

  return markdownToDocument({ markdown: marked, type: "comments" }).pipe(
    Effect.map((document) => withCitations(document).content ?? []),
    Effect.catchTag("MarkdownDocumentError", () => Effect.succeed(plainTextBlocks(marked))),
    Effect.map((blocks) => voicedBlocks(blocks, room)),
  );
};

const createdItemBlock = ({ targetUrl, targetRef }: ReplyActionEntry) =>
  pipe(
    Option.fromNullable(targetUrl),
    Option.flatMap((url) => Option.fromNullable(parseExternalReferenceUrl(url))),
    Option.filter(({ provider }) => provider === "linear" || provider === "github"),
    Option.flatMap((attrs) =>
      Schema.decodeUnknownOption(ExternalReferenceAttrsSchema)({
        ...attrs,
        title: attrs.title ?? targetRef ?? attrs.url,
      }),
    ),
    Option.map((attrs): JSONContent => ({ type: "referenceBlock", attrs })),
  );

const succeededLine = ({ targetUrl, targetRef }: ReplyActionEntry, toolkitName: string) =>
  paragraphNode([
    textNode(actionSucceededLine(toolkitName)),
    ...Option.match(Option.filter(Option.fromNullable(targetUrl), isSafeLinkHref), {
      onNone: () => [],
      onSome: (url) => [
        textNode(" "),
        textNode(targetRef ?? url, [{ type: "link", attrs: { href: url } }]),
      ],
    }),
  ]);

const actionBlocks = (action: ReplyActionEntry) => {
  const toolkitName = pipe(
    Option.fromNullable(action.toolkitSlug),
    Option.map(toolkitDisplayName),
    Option.getOrElse(() => UNKNOWN_TOOLKIT_NAME),
  );

  return Match.value(action.state).pipe(
    Match.when("succeeded", () => [
      Option.getOrElse(createdItemBlock(action), () => succeededLine(action, toolkitName)),
    ]),
    Match.when("failed", () => [
      paragraphNode(
        actionFailedLine({
          toolkitName,
          category: action.failureCategory ?? "unknown",
          member: action.member,
        }),
      ),
    ]),
    Match.when("unknown", () => [textParagraphNode(actionUnknownLine(toolkitName))]),
    Match.exhaustive,
  );
};

const memoryBlocks = (
  fact: string | null,
  line: (ending: MemoryLineEnding) => ReadonlyArray<JSONContent>,
) =>
  Option.match(Option.filter(Option.fromNullable(fact), isVisibleText), {
    onNone: () => [paragraphNode(line("."))],
    onSome: (text) => [
      paragraphNode(line(":")),
      { type: "blockquote", content: plainTextBlocks(text) },
    ],
  });

const callBlocks = (url: string) =>
  pipe(
    Option.fromNullable(parseReferenceUrl(url, { appOrigins: APP_ORIGINS })),
    Option.flatMap(Schema.decodeUnknownOption(ExternalReferenceAttrsSchema)),
    Option.match({
      onNone: () => [paragraphNode([textNode(url, [{ type: "link", attrs: { href: url } }])])],
      onSome: (attrs): ReadonlyArray<JSONContent> => [{ type: "referenceBlock", attrs }],
    }),
  );

const footerBlocks = (entry: ReplyFooterEntry) =>
  ReplyFooterEntry.$match(entry, {
    action: actionBlocks,
    remembered: ({ circle, fact }) =>
      memoryBlocks(fact, (ending) => rememberedLine(circle, ending)),
    forgot: ({ circle, fact }) => memoryBlocks(fact, (ending) => forgotLine(circle, ending)),
    rememberedForPair: ({ fact }) => memoryBlocks(fact, pairRememberedLine),
    forgotForPair: ({ fact }) => memoryBlocks(fact, pairForgotLine),
    memoryChangeFailed: ({ kind }) => [textParagraphNode(memoryChangeFailedLine(kind))],
    line: ({ text }) => [textParagraphNode(text)],
    call: ({ url }) => callBlocks(url),
    integrationBlock: ({ attrs }) => [makeIntegrationBlockNode(attrs)],
  });

const validateComments = (content: ReadonlyArray<JSONContent>) =>
  validateTiptapDocument({ type: "comments", document: documentNode(content) });

export interface CircleAgentReplyDocumentOptions extends AgentReplyDocumentOptions {
  readonly room?: CircleAgentReplyRoom;
}

export const agentReplyDocument = Effect.fn("circleAgent.agentReplyDocument")(function* ({
  markdown,
  block,
  footer,
  room = EMPTY_ROOM,
}: CircleAgentReplyDocumentOptions) {
  const text = Option.filter(markdown, isVisibleText);
  const body = yield* Option.match(text, {
    onNone: () => Effect.succeed(Array.empty<JSONContent>()),
    onSome: (value) => markdownBlocks(value, room),
  });
  const blockNodes = Option.match(block, {
    onNone: () => [],
    onSome: (attrs) => [makeAgentBlockNode(attrs)],
  });
  const content = [...body, ...Array.flatMap(footer, footerBlocks), ...blockNodes];

  if (!Array.isNonEmptyArray(content)) return yield* new EmptyAgentReplyError();

  return yield* validateComments(content).pipe(
    Effect.catchTag("ParseError", () =>
      validateComments([
        ...plainTextBlocks(
          scrubDashes(
            mentionTagsAsText(
              Option.getOrElse(text, () => ""),
              room,
            ),
          ),
        ),
        ...blockNodes,
      ]),
    ),
    Effect.catchTag("ParseError", () => Effect.fail(new InvalidAgentReplyError())),
  );
});
