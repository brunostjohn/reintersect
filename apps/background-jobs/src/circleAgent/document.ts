import type { JSONContent } from "@tiptap/core";
import type {
  AgentReplyDocumentOptions,
  MemoryLineEnding,
  ReplyActionEntry,
  ReplyCircle,
  ReplyMemoryEntry,
} from "./replyTypes.ts";
import { appUrl } from "@reintersect/effect/utils";
import {
  documentNode,
  ExternalReferenceAttrsSchema,
  isSafeLinkHref,
  makeAgentBlockNode,
  paragraphNode,
  parseExternalReferenceUrl,
  parseReferenceUrl,
  textNode,
  textParagraphNode,
} from "@reintersect/tiptap/isomorphic";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { markdownToDocument } from "@reintersect/tiptap/server";
import { Array, Effect, Match, Option, Predicate, pipe, Schema, String } from "effect";
import {
  actionFailedLine,
  actionSucceededLine,
  actionUnknownLine,
  forgotLine,
  memoryChangeFailedLine,
  rememberedLine,
  toolkitDisplayName,
  UNKNOWN_TOOLKIT_NAME,
} from "./copy.ts";
import { EmptyAgentReplyError, InvalidAgentReplyError, ReplyFooterEntry } from "./replyTypes.ts";

const APP_ORIGINS = [appUrl];
const HARD_BREAK: JSONContent = { type: "hardBreak" };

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

const markdownBlocks = (markdown: string) =>
  markdownToDocument({ markdown, type: "comments" }).pipe(
    Effect.map((document) => withCitations(document).content ?? []),
    Effect.catchTag("MarkdownDocumentError", () => Effect.succeed(plainTextBlocks(markdown))),
  );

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
  { circle, fact }: ReplyMemoryEntry,
  line: (circle: ReplyCircle, ending: MemoryLineEnding) => ReadonlyArray<JSONContent>,
) =>
  Option.match(Option.filter(Option.fromNullable(fact), isVisibleText), {
    onNone: () => [paragraphNode(line(circle, "."))],
    onSome: (text) => [
      paragraphNode(line(circle, ":")),
      { type: "blockquote", content: plainTextBlocks(text) },
    ],
  });

const footerBlocks = (entry: ReplyFooterEntry) =>
  ReplyFooterEntry.$match(entry, {
    action: actionBlocks,
    remembered: (memory) => memoryBlocks(memory, rememberedLine),
    forgot: (memory) => memoryBlocks(memory, forgotLine),
    memoryChangeFailed: ({ kind }) => [textParagraphNode(memoryChangeFailedLine(kind))],
    line: ({ text }) => [textParagraphNode(text)],
  });

const validateComments = (content: ReadonlyArray<JSONContent>) =>
  validateTiptapDocument({ type: "comments", document: documentNode(content) });

export const agentReplyDocument = Effect.fn("circleAgent.agentReplyDocument")(function* ({
  markdown,
  block,
  footer,
}: AgentReplyDocumentOptions) {
  const text = Option.filter(markdown, isVisibleText);
  const body = yield* Option.match(text, {
    onNone: () => Effect.succeed(Array.empty<JSONContent>()),
    onSome: markdownBlocks,
  });
  const blockNodes = Option.match(block, {
    onNone: () => [],
    onSome: (attrs) => [makeAgentBlockNode(attrs)],
  });
  const content = [...body, ...Array.flatMap(footer, footerBlocks), ...blockNodes];

  if (!Array.isNonEmptyArray(content)) return yield* new EmptyAgentReplyError();

  return yield* validateComments(content).pipe(
    Effect.catchTag("ParseError", () =>
      validateComments([...plainTextBlocks(Option.getOrElse(text, () => "")), ...blockNodes]),
    ),
    Effect.catchTag("ParseError", () => Effect.fail(new InvalidAgentReplyError())),
  );
});
