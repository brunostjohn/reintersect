import type { JSONContent } from "@tiptap/core";
import type { CircleAgentContext } from "./contextTypes";
import type {
  AgentReplyDocumentOptions,
  MemoryLineEnding,
  ReplyActionEntry,
} from "./replyTypes.ts";
import type { PendingAgentBlock, VisualReplyRoom } from "./visualReply";
import {
  documentNode,
  ExternalReferenceAttrsSchema,
  INTEGRATION_BLOCK,
  isSafeLinkHref,
  makeAgentBlockNode,
  makeIntegrationBlockNode,
  paragraphNode,
  parseExternalReferenceUrl,
  parseReferenceUrl,
  plainTextFromContent,
  QUOTE_NODE_TYPE,
  textNode,
  textParagraphNode,
} from "@reintersect/tiptap/isomorphic";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { Array, Effect, Match, Option, pipe, Schema, String } from "effect";
import {
  actionFailedLine,
  actionSucceededLine,
  actionUnknownLine,
  forgotLine,
  memoryChangeFailedLine,
  pairForgotLine,
  pairRememberedLine,
  rememberedLine,
  runNeedsYouLine,
  toolkitDisplayName,
  UNKNOWN_TOOLKIT_NAME,
} from "./copy.ts";
import { EmptyAgentReplyError, InvalidAgentReplyError, ReplyFooterEntry } from "./replyTypes.ts";
import {
  APP_ORIGINS,
  compileReplyMarkdown,
  placeAgentBlocks,
  plainTextBlocks,
} from "./visualReply";

const EMPTY_ROOM: VisualReplyRoom = { usableEmoji: [], roster: [], askerMemberId: "" };

type ReplyRoomContext = Pick<
  CircleAgentContext,
  "emoji" | "roster" | "speaker" | "reader" | "conversation" | "audience"
>;

export const circleAgentReplyRoom = ({
  emoji,
  roster,
  speaker,
  reader,
  conversation,
  audience,
}: ReplyRoomContext): VisualReplyRoom => {
  const asker = Option.map(speaker, ({ memberId }) => memberId);

  return {
    usableEmoji: emoji.usable,
    roster: roster.members,
    askerMemberId: Option.getOrElse(asker, () => EMPTY_ROOM.askerMemberId),
    audience,
    visuals: {
      organizationId: reader.orgId,
      circleId: conversation.circle.id,
      postId: conversation.postId,
      reader,
      creatorMemberId: asker,
    },
  };
};

const isVisibleText = (value: string) => String.isNonEmpty(String.trim(value));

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
    attention: ({ member }) => [paragraphNode(runNeedsYouLine(member))],
  });

const validateComments = (content: ReadonlyArray<JSONContent>) =>
  validateTiptapDocument({ type: "comments", document: documentNode(content) });

const plainBody = (body: ReadonlyArray<JSONContent>) =>
  Array.flatMap(body, (node) =>
    Match.value(node.type).pipe(
      Match.when(INTEGRATION_BLOCK, () => [node]),
      Match.when(QUOTE_NODE_TYPE, () => []),
      Match.when("referenceBlock", () =>
        Option.match(Schema.decodeUnknownOption(ExternalReferenceAttrsSchema)(node.attrs), {
          onNone: () => [],
          onSome: ({ url }) => plainTextBlocks(url),
        }),
      ),
      Match.orElse(() => plainTextBlocks(plainTextFromContent(node))),
    ),
  );

export const replyFooterNodes = ({
  footer,
  block,
}: Pick<AgentReplyDocumentOptions, "footer" | "block">) => [
  ...Array.flatMap(footer, footerBlocks),
  ...Option.match(block, {
    onNone: () => [],
    onSome: (attrs) => [makeAgentBlockNode(attrs)],
  }),
];

export const plainReplyRoom = ({
  usableEmoji,
  roster,
  askerMemberId,
  audience,
}: VisualReplyRoom) => ({ usableEmoji, roster, askerMemberId, audience });

export interface CircleAgentReplyDocumentOptions extends AgentReplyDocumentOptions {
  readonly room?: VisualReplyRoom;
}

export const agentReplyDocument = Effect.fn("circleAgent.agentReplyDocument")(function* ({
  markdown,
  block,
  footer,
  room = EMPTY_ROOM,
}: CircleAgentReplyDocumentOptions) {
  const visuals = Option.fromNullable(room.visuals);
  const compiled = yield* Option.match(Option.filter(markdown, isVisibleText), {
    onNone: () =>
      Effect.succeed({
        document: documentNode(),
        pendingBlocks: Array.empty<PendingAgentBlock>(),
      }),
    onSome: (value) =>
      compileReplyMarkdown({
        markdown: value,
        room,
        scope: Option.map(
          Option.all({ target: visuals, scope: Option.fromNullable(room.audience) }),
          ({ target, scope }) => ({
            organizationId: target.organizationId,
            audience: Effect.succeedSome({ reader: target.reader, scope }),
          }),
        ),
      }),
  });
  const body = compiled.document.content ?? [];
  const trailing = replyFooterNodes({ footer, block });
  const content = [...body, ...trailing];

  if (!Array.isNonEmptyArray(content)) return yield* new EmptyAgentReplyError();

  const validated = yield* validateComments(content).pipe(
    Effect.catchTag("ParseError", () => validateComments([...plainBody(body), ...trailing])),
    Effect.catchTag("ParseError", () => Effect.fail(new InvalidAgentReplyError())),
  );

  return yield* Option.match(visuals, {
    onNone: () => Effect.succeed(validated),
    onSome: ({ organizationId, circleId, creatorMemberId }) =>
      placeAgentBlocks({
        content: validated,
        pendingBlocks: compiled.pendingBlocks,
        organizationId,
        circleId,
        creatorMemberId,
      }),
  });
});
