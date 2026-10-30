import type { Prisma } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, Option, pipe } from "effect";
import { CHAT_IMPORT_MEMORY_MESSAGE_MAX_CHARS } from "#chatImport/constants";
import { threadIdOf } from "#chatImport/threadId";
import { safeChatText } from "#memory/rawChatSource";
import { UNNAMED_MEMBER } from "#memory/scopes";
import { clip } from "#memory/transcript";
import { MEMORY_WINDOW_MAX_CHARS } from "#memory/watermark";

export interface SlackMemoryWindowBound {
  readonly at: number;
  readonly id: string;
}

export interface SlackMemoryWindow {
  readonly day: string;
  readonly part: number;
  readonly from: SlackMemoryWindowBound;
  readonly through: SlackMemoryWindowBound;
  readonly privateSource: boolean;
  readonly sourceChannelId: string;
  readonly teamId: string;
}

export const windowRangeWhere = ({ from, through }: SlackMemoryWindow) =>
  ({
    createdAt: { gte: new Date(from.at), lte: new Date(through.at) },
    AND: [
      { OR: [{ createdAt: { gt: new Date(from.at) } }, { id: { gte: from.id } }] },
      { OR: [{ createdAt: { lt: new Date(through.at) } }, { id: { lte: through.id } }] },
    ],
  }) satisfies Prisma.ChatArchiveMessageWhereInput;

const WINDOW_PAGE_ROWS = 250;

interface PromotedSlackThreadsOptions {
  readonly importId: string;
  readonly sourceChannelId: string;
  readonly sourceThreadId: ReadonlyArray<string>;
}

const promotedSlackThreads = Effect.fn("memory.chatArchive.promotedThreads")(function* ({
  importId,
  sourceChannelId,
  sourceThreadId,
}: PromotedSlackThreadsOptions) {
  const db = yield* PrismaService;

  const parents = yield* db.chatArchiveMessage.findMany({
    where: {
      importId,
      sourceChannelId,
      kind: "threadParent",
      postId: { not: null },
      OR: [
        { sourceThreadId: { in: [...sourceThreadId] } },
        { sourceThreadId: null, sourceMessageId: { in: [...sourceThreadId] } },
      ],
    },
    select: { sourceMessageId: true, sourceThreadId: true },
  });

  return HashSet.fromIterable(Array.map(parents, threadIdOf));
});

interface SlackWindowMessage {
  readonly authorName: string;
  readonly authorTimeZone: string | null;
  readonly createdAt: Date;
  readonly id: string;
  readonly matchedMemberId: string | null;
  readonly text: string;
}

interface SlackWindowScan {
  readonly after: Option.Option<{ readonly createdAt: Date; readonly id: string }>;
  readonly chars: number;
  readonly done: boolean;
  readonly messages: ReadonlyArray<SlackWindowMessage>;
}

const EMPTY_WINDOW_SCAN: SlackWindowScan = {
  after: Option.none(),
  chars: 0,
  done: false,
  messages: [],
};

interface ScanSlackWindowPageOptions {
  readonly importId: string;
  readonly scan: SlackWindowScan;
  readonly window: SlackMemoryWindow;
}

const scanSlackWindowPage = Effect.fn("memory.chatArchive.windowPage")(function* ({
  importId,
  scan,
  window,
}: ScanSlackWindowPageOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.chatArchiveMessage.findMany({
    where: {
      importId,
      promotedAt: null,
      outsideWindow: false,
      plainText: { not: "" },
      author: { is: { isBot: false } },
      teamId: window.teamId,
      sourceChannelId: window.sourceChannelId,
      ...windowRangeWhere(window),
      OR: pipe(
        scan.after,
        Option.map(({ createdAt, id }) => [
          { createdAt: { gt: createdAt } },
          { createdAt, id: { gt: id } },
        ]),
        Option.getOrUndefined,
      ),
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: WINDOW_PAGE_ROWS,
    select: {
      id: true,
      sourceThreadId: true,
      plainText: true,
      createdAt: true,
      author: { select: { displayName: true, realName: true, tz: true, matchedMemberId: true } },
    },
  });
  const promoted = yield* promotedSlackThreads({
    importId,
    sourceChannelId: window.sourceChannelId,
    sourceThreadId: pipe(
      rows,
      Array.filterMap(({ sourceThreadId }) => Option.fromNullable(sourceThreadId)),
      Array.dedupe,
    ),
  });
  const messages = pipe(
    rows,
    Array.filter(
      ({ sourceThreadId }) => sourceThreadId === null || !HashSet.has(promoted, sourceThreadId),
    ),
    Array.filterMap((row) =>
      pipe(
        safeChatText(clip(row.plainText, CHAT_IMPORT_MEMORY_MESSAGE_MAX_CHARS)),
        Option.liftPredicate((text) => text.length > 0),
        Option.map(
          (text): SlackWindowMessage => ({
            authorName: row.author?.realName || row.author?.displayName || UNNAMED_MEMBER,
            authorTimeZone: row.author?.tz ?? null,
            createdAt: row.createdAt,
            id: row.id,
            matchedMemberId: row.author?.matchedMemberId ?? null,
            text,
          }),
        ),
      ),
    ),
  );
  const chars = Array.reduce(messages, scan.chars, (total, { text }) => total + text.length);

  return {
    after: Option.map(Array.last(rows), ({ createdAt, id }) => ({ createdAt, id })),
    chars,
    done: rows.length < WINDOW_PAGE_ROWS || chars > MEMORY_WINDOW_MAX_CHARS,
    messages: [...scan.messages, ...messages],
  };
});

interface LoadSlackWindowMessagesOptions {
  readonly importId: string;
  readonly window: SlackMemoryWindow;
}

export const loadSlackWindowMessages = Effect.fn("memory.chatArchive.windowMessages")(function* ({
  importId,
  window,
}: LoadSlackWindowMessagesOptions) {
  const { messages } = yield* Effect.iterate(EMPTY_WINDOW_SCAN, {
    while: ({ done }) => !done,
    body: (scan) => scanSlackWindowPage({ importId, scan, window }),
  });

  return messages;
});
