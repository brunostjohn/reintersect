import type { Prisma } from "@reintersect/database/generatedClient";
import type { OutgoingChatMessage } from "#connect/messages/types";
import type { ApplyDeliveryOptions } from "#connect/types";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { Effect, Either, Match, Option } from "effect";
import { deliveryPolicy } from "#connect/policy";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

export const CHAT_MESSAGE_ONLY_CODE = "not_a_chat_message";

const MESSAGE_AUTHOR_SELECT = {
  ...ACTOR_IDENTITY_SELECT,
  externalUserId: true,
  sourcePeerId: true,
} satisfies Prisma.ActorSelect;

const SOURCE_MESSAGE_SELECT = {
  id: true,
  content: true,
  internal: true,
  postId: true,
  filing: true,
  post: { select: { appStreamId: true } },
  author: { select: MESSAGE_AUTHOR_SELECT },
  replyToMessage: { select: { id: true, author: { select: MESSAGE_AUTHOR_SELECT } } },
  repliesTo: { select: { id: true, author: { select: MESSAGE_AUTHOR_SELECT } } },
  connectReplica: { select: { object: { select: { originPeerId: true } } } },
  streamEntry: { select: { id: true } },
} satisfies Prisma.TeamMessageBoardPostCommentSelect;

type SourceMessage = Prisma.TeamMessageBoardPostCommentGetPayload<{
  select: typeof SOURCE_MESSAGE_SELECT;
}>;

const toOutgoing = (row: SourceMessage): OutgoingChatMessage => ({
  outgoing: {
    kind: "message",
    originRowId: row.id,
    rootPostId: row.postId,
    repliesToId: null,
    title: Option.none(),
    content: row.content,
    author: row.author,
  },
  author: row.author,
  postId: row.postId,
  filing: row.filing,
  replyTo: Option.map(
    Option.orElse(Option.fromNullable(row.replyToMessage), () =>
      Option.fromNullable(row.repliesTo),
    ),
    ({ id, author }) => ({ messageId: id, author }),
  ),
});

export const loadOutgoingMessage = Effect.fn("connect.messages.loadOutgoing")(function* ({
  delivery,
  sourcePeer,
}: Pick<ApplyDeliveryOptions, "delivery" | "sourcePeer">) {
  const db = yield* PrismaService;

  const message = yield* db.teamMessageBoardPostComment
    .findUnique({
      where: { id: delivery.sourceRowId, ...PUBLISHED_COMMENT },
      select: SOURCE_MESSAGE_SELECT,
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.exists(message, ({ streamEntry }) => streamEntry === null)) {
    return Either.left(CHAT_MESSAGE_ONLY_CODE);
  }

  const decision = deliveryPolicy({
    op: delivery.op,
    objectKind: delivery.objectKind,
    sourcePeerId: sourcePeer.id,
    source: Option.map(message, (row) => ({
      internal: row.internal,
      rootAppStreamId: row.post?.appStreamId ?? null,
      authorKind: row.author.kind,
      rootAuthorKind: row.author.kind,
      registeredOriginPeerId: Option.fromNullable(row.connectReplica?.object.originPeerId),
    })),
  });

  return Match.value(decision).pipe(
    Match.withReturnType<Either.Either<OutgoingChatMessage, string>>(),
    Match.tagsExhaustive({
      skip: ({ reason }) => Either.left(reason),
      apply: () => Either.fromOption(Option.map(message, toOutgoing), () => "source_missing"),
    }),
  );
});
