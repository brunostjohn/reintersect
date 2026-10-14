import type { ChatMessage } from "@reintersect/chat-structuring/contract";
import type { FeedContext, PageRequest, Pseudonymiser } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect } from "effect";
import {
  reactionEvidenceOf,
  STRUCTURING_MESSAGE_SELECT,
  toStructuringMessage,
} from "#circleChat/load/messages";
import { pseudonymiserFor, scrubSecrets } from "./pseudonymise.ts";
import { inIdOrder, windowOf } from "./records.ts";
import { DELETED } from "./redact.ts";
import {
  eligibleCircle,
  keyed,
  keysetPage,
  liveConversation,
  liveMessage,
  pageRows,
} from "./scope.ts";

const MESSAGE_KEYSET = {
  id: Prisma.sql`message."id"`,
  at: Prisma.sql`GREATEST(message."createdAt", archived."materializedAt", replica."createdAt")`,
};

export const messagePageRows = (request: PageRequest) =>
  pageRows(Prisma.sql`
    SELECT ${keyed(MESSAGE_KEYSET)}
    FROM "TeamMessageBoardPostComment" AS message
    JOIN "CircleStreamEntry" AS entry ON entry."messageId" = message."id"
    JOIN "Team" AS circle ON circle."id" = message."teamId"
    LEFT JOIN "ChatArchiveMessage" AS archived ON archived."commentId" = message."id"
    LEFT JOIN "ConnectReplica" AS replica ON replica."commentId" = message."id"
    WHERE ${eligibleCircle(request.scope)}
      AND ${liveMessage(request.scope, "message")}
      AND (
        message."postId" IS NULL
        OR (${liveConversation(request.scope, Prisma.sql`message."postId"`)})
      )
      ${keysetPage(MESSAGE_KEYSET, request)}
  `);

export interface PseudonymiseMessageOptions {
  readonly message: ChatMessage;
  readonly window: string;
  readonly pseudonymiser: Pseudonymiser;
  readonly gone: ReadonlySet<string>;
}

const linkOrDeleted = (gone: ReadonlySet<string>, id: string | undefined) =>
  id === undefined || !gone.has(id) ? id : DELETED;

export const pseudonymiseMessage = ({
  message,
  window,
  pseudonymiser,
  gone,
}: PseudonymiseMessageOptions) => ({
  ...message,
  authorId: pseudonymiser.person(message.authorId),
  text: pseudonymiser.text(window, message.text),
  replyToId: linkOrDeleted(gone, message.replyToId),
  threadRootId: linkOrDeleted(gone, message.threadRootId),
  mentions: Array.map(message.mentions, pseudonymiser.person),
  references: Array.map(message.references, scrubSecrets),
  attachments: Array.map(message.attachments, ({ name, caption, ...attachment }) => ({
    ...attachment,
    ...(name === undefined ? {} : { name: pseudonymiser.text(window, name) }),
    ...(caption === undefined ? {} : { caption: pseudonymiser.text(window, caption) }),
  })),
  reactions: Array.map(message.reactions, (reaction) => ({
    ...reaction,
    actorIds: Array.map(reaction.actorIds, pseudonymiser.person),
  })),
});

export const messageRecords = Effect.fn("circleChat.export.messageRecords")(function* (
  ids: ReadonlyArray<string>,
  context: FeedContext,
) {
  const db = yield* PrismaService;

  const rows = inIdOrder(
    ids,
    yield* db.teamMessageBoardPostComment.findMany({
      where: { id: { in: [...ids] } },
      select: STRUCTURING_MESSAGE_SELECT,
    }),
  );
  const window = (row: (typeof rows)[number]) => windowOf(row.teamId ?? "", row.createdAt);
  const pseudonymiser = pseudonymiserFor(context, Array.map(rows, window));

  return Array.map(rows, (row) => {
    const { message, filing, postId } = toStructuringMessage(row);

    return {
      ...pseudonymiseMessage({ message, window: window(row), pseudonymiser, gone: context.gone }),
      timedReactions: Array.zipWith(row.reactions, reactionEvidenceOf(row), (reaction, seen) => ({
        emoji: reaction.emoji,
        actorId: pseudonymiser.person(seen.actorId),
        at: reaction.createdAt.toISOString(),
      })),
      circleId: row.teamId,
      conversationId: postId,
      filing,
      window: window(row),
    };
  });
});
