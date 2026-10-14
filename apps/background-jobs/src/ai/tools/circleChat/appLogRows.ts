import type { JSONContent } from "@tiptap/core";
import type { ReadableCircle } from "./types";
import { type Prisma, PrismaService } from "@reintersect/database";
import { getChatMessagePermalink, getConversationPermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { conversationTitlePlainText, convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, Option, pipe, String } from "effect";
import { boundedText } from "./text";

export const APP_EVENT_MAX_CHARS = 400;

const LOG_ENTRY_SELECT = {
  id: true,
  createdAt: true,
  appStream: { select: { id: true, name: true } },
  comment: { select: { content: true } },
  post: {
    select: {
      id: true,
      title: true,
      aiGeneratedTitle: true,
      content: true,
      promotedAt: true,
      card: { select: { titleText: true } },
      streamEntry: { select: { id: true } },
    },
  },
} satisfies Prisma.AppStreamLogEntrySelect;

type LogEntryRow = Prisma.AppStreamLogEntryGetPayload<{ select: typeof LOG_ENTRY_SELECT }>;

export interface LoadAppLogOptions {
  readonly circleId: string;
  readonly appStreamId: Option.Option<string>;
  readonly since: Option.Option<Date>;
  readonly cursor: Option.Option<string>;
  readonly limit: number;
}

export const loadAppLog = Effect.fn("ai.ReadAppLog.load")(function* ({
  circleId,
  appStreamId,
  since,
  cursor,
  limit,
}: LoadAppLogOptions) {
  const db = yield* PrismaService;

  const [apps, rows] = yield* Effect.all([
    db.appStream.findMany({
      where: { teamId: circleId },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true },
    }),
    db.appStreamLogEntry.findMany({
      where: {
        AND: [
          { teamId: circleId, post: { teamId: circleId } },
          ...Option.toArray(Option.map(appStreamId, (id) => ({ appStreamId: id }))),
          ...Option.toArray(Option.map(since, (from) => ({ createdAt: { gte: from } }))),
          ...Option.toArray(Option.map(cursor, (before) => ({ id: { lt: before } }))),
        ],
      },
      orderBy: { id: "desc" },
      take: limit + 1,
      select: LOG_ENTRY_SELECT,
    }),
  ]);

  return { apps, rows: Array.take(rows, limit), more: rows.length > limit };
});

const threadTitle = (post: LogEntryRow["post"]) =>
  pipe(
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

export const appLogEvent = Effect.fn("ai.ReadAppLog.event")(function* (
  row: LogEntryRow,
  circle: ReadableCircle,
) {
  const source = Option.match(Option.fromNullable(row.comment), {
    onNone: () => ({ type: "posts" as const, content: row.post.content }),
    onSome: ({ content }) => ({ type: "comments" as const, content }),
  });
  const title = yield* threadTitle(row.post);
  const plain = yield* convertToPlainText(source.type, source.content as JSONContent);
  const { text, truncated } = boundedText(plain, APP_EVENT_MAX_CHARS);
  const chatEntry = Option.filter(
    Option.fromNullable(row.post.streamEntry),
    () => row.post.promotedAt !== null,
  );

  return {
    id: row.id,
    app: row.appStream,
    at: row.createdAt,
    title,
    summary: text,
    ...(truncated ? { truncated } : {}),
    conversationId: row.post.id,
    movedToChat: row.post.promotedAt !== null,
    ...Option.match(chatEntry, {
      onNone: () => ({}),
      onSome: ({ id }) => ({
        chatLink: getChatMessagePermalink({ origin: appUrl, teamSlug: circle.slug, messageId: id }),
      }),
    }),
    link: getConversationPermalink({ origin: appUrl, teamSlug: circle.slug, postId: row.post.id }),
  };
});
