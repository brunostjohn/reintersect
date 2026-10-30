import type { MemoryMessageIdentity, MemoryScopeKind } from "@reintersect/agent-memory";
import type { SlackMemoryWindow } from "#memory/chatArchiveWindow";
import type { RawChatMessage } from "#memory/rawChatSource";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, pipe } from "effect";
import {
  CHAT_IMPORT_MEMORY_MESSAGE_MAX_CHARS,
  CHAT_IMPORT_MEMORY_MESSAGE_OVERHEAD_CHARS,
  CHAT_IMPORT_MEMORY_PART_CHARS,
} from "#chatImport/constants";
import { SlackMemoryCircleRemovedError } from "#memory/chatArchiveSource";
import { windowRangeWhere } from "#memory/chatArchiveWindow";
import { buildRawChatMemorySource, safeChatText } from "#memory/rawChatSource";
import { UNNAMED_MEMBER, UNNAMED_WORKSPACE } from "#memory/scopes";
import { clip } from "#memory/transcript";

const CHAT_PART_MAX_ROWS =
  CHAT_IMPORT_MEMORY_PART_CHARS / CHAT_IMPORT_MEMORY_MESSAGE_OVERHEAD_CHARS + 1;

const PRIVATE_CHAT_SCOPE_KINDS: ReadonlyArray<MemoryScopeKind> = ["circle"];

const PUBLIC_CHAT_SCOPE_KINDS: ReadonlyArray<MemoryScopeKind> = ["circle", "workspace"];

export interface ChatDayOptions {
  readonly importId: string;
  readonly window: SlackMemoryWindow;
}

export const loadChatDayMessages = Effect.fn("chatImport.memory.chatDayMessages")(function* ({
  importId,
  window,
}: ChatDayOptions) {
  const db = yield* PrismaService;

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
      ...windowRangeWhere(window),
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: CHAT_PART_MAX_ROWS,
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
  readonly window: SlackMemoryWindow;
  readonly messages: ReadonlyArray<RawChatMessage>;
}

export const buildImportedChatMemorySource = Effect.fn("chatImport.memory.chatSource")(function* ({
  currentDate,
  organizationId,
  window,
  messages,
}: ImportedChatMemorySourceOptions) {
  const db = yield* PrismaService;

  const team = yield* db.team
    .findUnique({
      where: { id: window.teamId },
      select: { name: true, visibility: true, org: { select: { name: true } } },
    })
    .pipe(
      Effect.flatMap((found) =>
        Option.match(Option.fromNullable(found), {
          onNone: () =>
            Effect.fail(
              new SlackMemoryCircleRemovedError({
                message: "The circle these chat messages were imported into no longer exists.",
                teamId: window.teamId,
              }),
            ),
          onSome: Effect.succeed,
        }),
      ),
    );
  const privateSource = window.privateSource || team.visibility === "private";
  const built = yield* buildRawChatMemorySource({
    circle: {
      teamId: window.teamId,
      name: team.name,
      workspaceName: team.org.name || UNNAMED_WORKSPACE,
    },
    currentDate,
    organizationId,
    privateSource,
    circleScopeOnly: privateSource,
    messages,
    identityFor: ({ handle, messageId, authorMemberId }): MemoryMessageIdentity => ({
      handle,
      kind: "reply",
      authorMemberId,
      postId: null,
      replyId: messageId,
    }),
  });

  return {
    ...built,
    scopeKinds: privateSource ? PRIVATE_CHAT_SCOPE_KINDS : PUBLIC_CHAT_SCOPE_KINDS,
  };
});
