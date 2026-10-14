import type { MemoryMessageIdentity } from "@reintersect/agent-memory";
import type { SlackMemoryWindow } from "#memory/chatArchiveWindow";
import type { RawChatMessage } from "#memory/rawChatSource";
import { PrismaService } from "@reintersect/database";
import { Array, Duration, Effect, Option, pipe } from "effect";
import { CHAT_IMPORT_MEMORY_MESSAGE_MAX_CHARS } from "#chatImport/constants";
import { SlackMemoryCircleRemovedError } from "#memory/chatArchiveSource";
import { buildRawChatMemorySource, safeChatText } from "#memory/rawChatSource";
import { UNNAMED_MEMBER, UNNAMED_WORKSPACE } from "#memory/scopes";
import { clip } from "#memory/transcript";

const DAY_MS = Duration.toMillis(Duration.days(1));

const CHAT_DAY_MAX_ROWS = 500;

export interface ChatDayOptions {
  readonly importId: string;
  readonly window: SlackMemoryWindow;
}

export const loadChatDayMessages = Effect.fn("chatImport.memory.chatDayMessages")(function* ({
  importId,
  window,
}: ChatDayOptions) {
  const db = yield* PrismaService;

  const dayStart = new Date(`${window.day}T00:00:00.000Z`);
  const rows = yield* db.chatArchiveMessage.findMany({
    where: {
      importId,
      teamId: window.teamId,
      sourceChannelId: window.sourceChannelId,
      materializedAt: { not: null },
      outsideWindow: false,
      plainText: { not: "" },
      author: { is: { isBot: false } },
      comment: { is: { streamEntry: { isNot: null } } },
      createdAt: { gte: dayStart, lt: new Date(dayStart.getTime() + DAY_MS) },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: CHAT_DAY_MAX_ROWS,
    select: {
      commentId: true,
      plainText: true,
      createdAt: true,
      author: { select: { displayName: true, realName: true, tz: true, matchedMemberId: true } },
    },
  });

  return Array.filterMap(rows, (row) =>
    pipe(
      Option.all({
        id: Option.fromNullable(row.commentId),
        text: Option.liftPredicate(
          safeChatText(clip(row.plainText, CHAT_IMPORT_MEMORY_MESSAGE_MAX_CHARS)),
          (text) => text.length > 0,
        ),
      }),
      Option.map(
        ({ id, text }): RawChatMessage => ({
          id,
          authorName: row.author?.realName || row.author?.displayName || UNNAMED_MEMBER,
          authorTimeZone: row.author?.tz ?? null,
          createdAt: row.createdAt,
          matchedMemberId: row.author?.matchedMemberId ?? null,
          text,
        }),
      ),
    ),
  );
});

export interface ImportedChatMemorySourceOptions {
  readonly currentDate: string;
  readonly organizationId: string;
  readonly teamId: string;
  readonly messages: ReadonlyArray<RawChatMessage>;
}

export const buildImportedChatMemorySource = Effect.fn("chatImport.memory.chatSource")(function* ({
  currentDate,
  organizationId,
  teamId,
  messages,
}: ImportedChatMemorySourceOptions) {
  const db = yield* PrismaService;

  const team = yield* db.team
    .findUnique({ where: { id: teamId }, select: { name: true, org: { select: { name: true } } } })
    .pipe(
      Effect.flatMap((found) =>
        Option.match(Option.fromNullable(found), {
          onNone: () =>
            Effect.fail(
              new SlackMemoryCircleRemovedError({
                message: "The circle these chat messages were imported into no longer exists.",
                teamId,
              }),
            ),
          onSome: Effect.succeed,
        }),
      ),
    );

  return yield* buildRawChatMemorySource({
    circle: { teamId, name: team.name, workspaceName: team.org.name || UNNAMED_WORKSPACE },
    currentDate,
    organizationId,
    privateSource: true,
    circleScopeOnly: true,
    messages,
    identityFor: ({ handle, messageId, authorMemberId }): MemoryMessageIdentity => ({
      handle,
      kind: "reply",
      authorMemberId,
      postId: null,
      replyId: messageId,
    }),
  });
});
