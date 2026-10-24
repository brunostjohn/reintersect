import type { JSONContent } from "@tiptap/core";
import type { AgentMessage } from "#ai/agentMessages/index";
import type { ChatEntryRow, ChatMessageRow, ConversationRow } from "./chatRows";
import type { ReadableCircle } from "./types";
import { getChatMessagePermalink } from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { conversationTitlePlainText } from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, Option, pipe, String } from "effect";
import {
  AGENT_MESSAGE_BUDGETS,
  loadAgentMessages,
  replyMessageInput,
} from "#ai/agentMessages/index";
import { ToolAudience } from "#ai/tools/audience";
import { formatActorName } from "#ai/tools/lib";
import { attachmentKindOf } from "#circleChat/load/messages";

const UNKNOWN_AUTHOR = "Someone";

const REACTION_SEPARATOR = "; ";

const authorOf = (author: ChatMessageRow["author"]) => formatActorName(author) ?? UNKNOWN_AUTHOR;

const conversationRef = Effect.fn("ai.ReadCircleChat.conversationRef")(function* (
  post: ConversationRow,
) {
  const title = yield* pipe(
    Option.fromNullable(post.card?.titleText),
    Option.filter(String.isNonEmpty),
    Option.match({
      onNone: () =>
        conversationTitlePlainText({
          title: post.title as JSONContent,
          aiGeneratedTitle: post.aiGeneratedTitle,
        }),
      onSome: Effect.succeed,
    }),
  );

  return {
    id: post.id,
    title,
    ...Option.match(Option.fromNullable(post.card), {
      onNone: () => ({}),
      onSome: ({ phase }) => ({ phase }),
    }),
    ...Option.match(Option.fromNullable(post.card?.circleStatus), {
      onNone: () => ({}),
      onSome: ({ label }) => ({ status: label }),
    }),
  };
});

interface EntryContext {
  readonly circle: ReadableCircle;
  readonly messages: HashMap.HashMap<string, AgentMessage>;
}

const chatLink = (circle: ReadableCircle, messageId: string) =>
  getChatMessagePermalink({ origin: appUrl, teamSlug: circle.slug, messageId });

const reactionSummary = (reactions: AgentMessage["reactions"]) =>
  Array.match(reactions, {
    onEmpty: () => ({}),
    onNonEmpty: (present) => ({
      reactions: Array.join(
        Array.map(present, ({ label, names }) => `${label} ${Array.join(names, ", ")}`),
        REACTION_SEPARATOR,
      ),
    }),
  });

interface MessageEntryOptions {
  readonly message: ChatMessageRow;
  readonly rendered: AgentMessage;
  readonly circle: ReadableCircle;
}

const messageEntry = Effect.fn("ai.ReadCircleChat.messageEntry")(function* ({
  message,
  rendered,
  circle,
}: MessageEntryOptions) {
  const conversation = yield* Effect.transposeMapOption(
    Option.fromNullable(message.post),
    conversationRef,
  );

  return {
    kind: "message" as const,
    id: message.id,
    author: authorOf(message.author),
    sentAt: message.saidAt ?? message.createdAt,
    text: rendered.body,
    ...(rendered.truncated ? { truncated: true } : {}),
    ...Option.match(rendered.replyTo, {
      onNone: () => ({}),
      onSome: ({ id, authorName, excerpt }) => ({ replyTo: { id, author: authorName, excerpt } }),
    }),
    conversation: Option.getOrNull(conversation),
    ...reactionSummary(rendered.reactions),
    ...Array.match(message.attachments, {
      onEmpty: () => ({}),
      onNonEmpty: (files) => ({
        attachments: Array.map(files, ({ id, fileName, mimeType }) => ({
          assetId: id,
          name: fileName,
          kind: attachmentKindOf(mimeType),
        })),
      }),
    }),
    ...Array.match(rendered.notes, {
      onEmpty: () => ({}),
      onNonEmpty: (notes) => ({ surfaced: notes }),
    }),
    link: chatLink(circle, message.id),
  };
});

const entryOf = (row: ChatEntryRow, context: EntryContext) =>
  pipe(
    [
      Option.flatMap(Option.fromNullable(row.message), (message) =>
        Option.map(HashMap.get(context.messages, message.id), (rendered) =>
          messageEntry({ message, rendered, circle: context.circle }),
        ),
      ),
      Option.map(Option.fromNullable(row.call), (call) =>
        Effect.succeed({
          kind: "call" as const,
          id: call.id,
          at: row.createdAt,
          ...(call.title === null ? {} : { title: call.title }),
          status: call.status,
          link: chatLink(context.circle, row.id),
        }),
      ),
      Option.map(Option.fromNullable(row.post), (post) =>
        Effect.map(conversationRef(post), (conversation) => ({
          kind: "conversation" as const,
          at: row.createdAt,
          conversation,
          link: chatLink(context.circle, row.id),
        })),
      ),
    ],
    Array.getSomes,
    Array.head,
  );

export interface ChatEntriesOptions {
  readonly rows: ReadonlyArray<ChatEntryRow>;
  readonly circle: ReadableCircle;
  readonly sharedOnly: boolean;
}

export const chatEntries = Effect.fn("ai.ReadCircleChat.entries")(function* ({
  rows,
  circle,
  sharedOnly,
}: ChatEntriesOptions) {
  const currentUser = yield* CurrentUser;
  const audience = yield* ToolAudience;

  const messageRows = Array.filterMap(rows, ({ message }) => Option.fromNullable(message));
  const rendered = yield* loadAgentMessages({
    rows: Array.map(messageRows, replyMessageInput),
    audience,
    viewer: Option.some(currentUser),
    budget: AGENT_MESSAGE_BUDGETS.readCircleChat,
    replyScope: { circleId: circle.id, sharedOnly },
  });
  const messages = HashMap.fromIterable(
    Array.map(rendered, (message) => [message.id, message] as const),
  );
  const context = { circle, messages };

  return yield* Effect.all(Array.filterMap(rows, (row) => entryOf(row, context)));
});
