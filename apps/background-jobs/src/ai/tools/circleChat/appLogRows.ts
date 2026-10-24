import type { JSONContent } from "@tiptap/core";
import type { AgentMessage } from "#ai/agentMessages/index";
import type { ReadableCircle } from "./types";
import { type Prisma, PrismaService } from "@reintersect/database";
import { getChatMessagePermalink, getConversationPermalink } from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { conversationTitlePlainText } from "@reintersect/tiptap/server";
import { Array, Effect, Option, pipe, String } from "effect";
import {
  AGENT_MESSAGE_BUDGETS,
  documentMessageInput,
  loadAgentMessages,
} from "#ai/agentMessages/index";
import { ToolAudience } from "#ai/tools/audience";

const LOG_ENTRY_SELECT = {
  id: true,
  createdAt: true,
  appStream: { select: { id: true, name: true } },
  comment: { select: { id: true, content: true } },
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

const logEntryInput = (row: LogEntryRow) =>
  documentMessageInput({
    ...Option.match(Option.fromNullable(row.comment), {
      onNone: () => ({ id: row.post.id, origin: "post" as const, content: row.post.content }),
      onSome: ({ id, content }) => ({ id, origin: "reply" as const, content }),
    }),
    postId: row.post.id,
    authorName: row.appStream.name,
    createdAt: row.createdAt,
  });

interface AppLogEventOptions {
  readonly row: LogEntryRow;
  readonly message: AgentMessage;
  readonly circle: ReadableCircle;
}

const appLogEvent = Effect.fn("ai.ReadAppLog.event")(function* ({
  row,
  message,
  circle,
}: AppLogEventOptions) {
  const title = yield* threadTitle(row.post);
  const chatEntry = Option.filter(
    Option.fromNullable(row.post.streamEntry),
    () => row.post.promotedAt !== null,
  );

  return {
    id: row.id,
    app: row.appStream,
    at: row.createdAt,
    title,
    summary: message.body,
    ...(message.truncated ? { truncated: true } : {}),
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

export const appLogEvents = Effect.fn("ai.ReadAppLog.events")(function* (
  rows: ReadonlyArray<LogEntryRow>,
  circle: ReadableCircle,
) {
  const currentUser = yield* CurrentUser;
  const audience = yield* ToolAudience;

  const messages = yield* loadAgentMessages({
    rows: Array.map(rows, logEntryInput),
    audience,
    viewer: Option.some(currentUser),
    budget: AGENT_MESSAGE_BUDGETS.readAppLog,
    replyScope: { circleId: circle.id, sharedOnly: false },
  });

  return yield* Effect.forEach(Array.zip(rows, messages), ([row, message]) =>
    appLogEvent({ row, message, circle }),
  );
});
