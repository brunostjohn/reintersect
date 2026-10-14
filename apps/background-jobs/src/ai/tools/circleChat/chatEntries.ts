import type { Prisma } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import type { SurfacedNotes } from "#ai/tools/surfacedNotes";
import type { ChatEntryRow, ChatMessageRow, ConversationRow } from "./chatRows";
import type { ReadableCircle } from "./types";
import { getChatMessagePermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { conversationTitlePlainText, convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, Option, Order, pipe, Record, String } from "effect";
import { formatActorName } from "#ai/tools/lib";
import { loadSurfacedNotes, surfacedFor } from "#ai/tools/surfacedNotes";
import { attachmentKindOf } from "#circleChat/load/messages";
import { reactionKeyToShortcode, resolveReactionEmoji } from "#emoji/reactionSignals";
import { CONNECT_LOCAL_AUTHOR_KINDS } from "#services/connectedCircles";
import { boundedText, excerptText } from "./text";

const UNKNOWN_AUTHOR = "Someone";

const UNKNOWN_CUSTOM_EMOJI = "[custom emoji]";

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
  readonly sharedOnly: boolean;
  readonly emojiNames: ReadonlyMap<string, string>;
  readonly surfaced: SurfacedNotes;
}

const chatLink = (circle: ReadableCircle, messageId: string) =>
  getChatMessagePermalink({ origin: appUrl, teamSlug: circle.slug, messageId });

const reactionSummary = (
  reactions: ChatMessageRow["reactions"],
  emojiNames: ReadonlyMap<string, string>,
) =>
  pipe(
    Array.groupBy(reactions, ({ emoji }) => emoji),
    Record.toEntries,
    Array.map(([key, rows]) => ({
      label: Option.getOrElse(reactionKeyToShortcode(key, emojiNames), () => UNKNOWN_CUSTOM_EMOJI),
      count: rows.length,
    })),
    Array.sortWith(({ count }) => count, Order.reverse(Order.number)),
    Array.map(({ label, count }) => `${label} ${count}`),
    Array.join(", "),
    Option.liftPredicate(String.isNonEmpty),
  );

const visibleTarget = (
  target: NonNullable<ChatMessageRow["replyToMessage"]>,
  { circle, sharedOnly }: EntryContext,
) =>
  target.teamId === circle.id &&
  !(
    sharedOnly &&
    (target.internal || Array.contains<string>(CONNECT_LOCAL_AUTHOR_KINDS, target.author.kind))
  );

const replyTarget = (message: ChatMessageRow, context: EntryContext) =>
  Effect.transposeMapOption(
    Option.filter(Option.fromNullable(message.replyToMessage), (target) =>
      visibleTarget(target, context),
    ),
    (target) =>
      Effect.map(convertToPlainText("comments", target.content as JSONContent), (text) => ({
        id: target.id,
        author: authorOf(target.author),
        excerpt: excerptText(text),
      })),
  );

const messageEntry = Effect.fn("ai.ReadCircleChat.messageEntry")(function* (
  message: ChatMessageRow,
  context: EntryContext,
) {
  const plain = yield* convertToPlainText("comments", message.content as JSONContent, {
    assetMarkers: true,
  });
  const replyTo = yield* replyTarget(message, context);
  const conversation = yield* Effect.transposeMapOption(
    Option.fromNullable(message.post),
    conversationRef,
  );
  const { text, truncated } = boundedText(plain);
  const surfaced = surfacedFor(context.surfaced, message.id);

  return {
    kind: "message" as const,
    id: message.id,
    author: authorOf(message.author),
    sentAt: message.saidAt ?? message.createdAt,
    text,
    ...(truncated ? { truncated } : {}),
    ...Option.match(replyTo, { onNone: () => ({}), onSome: (target) => ({ replyTo: target }) }),
    conversation: Option.getOrNull(conversation),
    ...Option.match(reactionSummary(message.reactions, context.emojiNames), {
      onNone: () => ({}),
      onSome: (reactions) => ({ reactions }),
    }),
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
    ...Array.match(surfaced, {
      onEmpty: () => ({}),
      onNonEmpty: (notes) => ({ surfaced: notes }),
    }),
    link: chatLink(context.circle, message.id),
  };
});

const entryOf = (row: ChatEntryRow, context: EntryContext) =>
  pipe(
    [
      Option.map(Option.fromNullable(row.message), (message) => messageEntry(message, context)),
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
  readonly orgId: string;
  readonly circleWhere: Prisma.TeamWhereInput;
}

export const chatEntries = Effect.fn("ai.ReadCircleChat.entries")(function* ({
  rows,
  circle,
  sharedOnly,
  orgId,
  circleWhere,
}: ChatEntriesOptions) {
  const [emojiNames, surfaced] = yield* Effect.all(
    [
      resolveReactionEmoji({
        orgId,
        keys: Array.flatMap(rows, ({ message }) =>
          Array.map(message?.reactions ?? [], ({ emoji }) => emoji),
        ),
      }),
      loadSurfacedNotes({
        messageIds: Array.filterMap(rows, ({ message }) =>
          Option.map(Option.fromNullable(message), ({ id }) => id),
        ),
        circleWhere,
      }),
    ],
    { concurrency: 2 },
  );
  const context = { circle, sharedOnly, emojiNames, surfaced };

  return yield* Effect.all(Array.filterMap(rows, (row) => entryOf(row, context)));
});
