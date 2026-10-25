import type { Prisma } from "@reintersect/database/generatedClient";
import type { DiscordOutgoing } from "#connect/discord/types";
import type { PolicySource } from "#connect/policy";
import type { ApplyDeliveryOptions } from "#connect/types";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { Effect, Either, Match, Option } from "effect";
import { discordPerson } from "#connect/discord/names";
import { deliveryPolicy } from "#connect/policy";
import { CONNECT_CHAT_CONVERSATION_CODE, CONNECT_CHAT_MESSAGE_CODE } from "#connect/types";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

const DISCORD_AUTHOR_SELECT = {
  ...ACTOR_IDENTITY_SELECT,
  externalUserId: true,
  sourcePeerId: true,
} satisfies Prisma.ActorSelect;

const ORIGIN_SELECT = { select: { object: { select: { originPeerId: true } } } } as const;

const SOURCE_POST_SELECT = {
  id: true,
  title: true,
  content: true,
  appStreamId: true,
  fromChat: true,
  author: { select: DISCORD_AUTHOR_SELECT },
  connectReplica: ORIGIN_SELECT,
} satisfies Prisma.TeamMessageBoardPostSelect;

const SOURCE_REPLY_SELECT = {
  id: true,
  content: true,
  internal: true,
  repliesToId: true,
  post: { select: { id: true, appStreamId: true, author: { select: DISCORD_AUTHOR_SELECT } } },
  repliesTo: { select: { author: { select: DISCORD_AUTHOR_SELECT } } },
  author: { select: DISCORD_AUTHOR_SELECT },
  connectReplica: ORIGIN_SELECT,
  streamEntry: { select: { id: true } },
} satisfies Prisma.TeamMessageBoardPostCommentSelect;

type LoadOutgoingOptions = Pick<ApplyDeliveryOptions, "delivery" | "sourcePeer">;

interface DecideOptions {
  readonly options: LoadOutgoingOptions;
  readonly source: Option.Option<PolicySource>;
  readonly outgoing: Option.Option<DiscordOutgoing>;
}

const decide = ({ options: { delivery, sourcePeer }, source, outgoing }: DecideOptions) =>
  Match.value(
    deliveryPolicy({
      op: delivery.op,
      objectKind: delivery.objectKind,
      sourcePeerId: sourcePeer.id,
      source,
    }),
  ).pipe(
    Match.withReturnType<Either.Either<DiscordOutgoing, string>>(),
    Match.tagsExhaustive({
      skip: ({ reason }) => Either.left(reason),
      apply: () => Either.fromOption(outgoing, () => "source_missing"),
    }),
  );

const loadPost = Effect.fn("connect.discord.loadPost")(function* (options: LoadOutgoingOptions) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost
    .findUnique({ where: { id: options.delivery.sourceRowId }, select: SOURCE_POST_SELECT })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.exists(post, ({ fromChat }) => fromChat)) {
    return Either.left(CONNECT_CHAT_CONVERSATION_CODE);
  }

  return decide({
    options,
    source: Option.map(post, (row) => ({
      internal: false,
      rootAppStreamId: row.appStreamId,
      authorKind: row.author.kind,
      rootAuthorKind: row.author.kind,
      registeredOriginPeerId: Option.fromNullable(row.connectReplica?.object.originPeerId),
    })),
    outgoing: Option.map(post, (row) => ({
      kind: "post" as const,
      originRowId: row.id,
      rootPostId: row.id,
      repliesToId: null,
      title: Option.some(row.title),
      content: row.content,
      author: row.author,
      rootAuthor: discordPerson(row.author),
      repliesTo: Option.none(),
    })),
  });
});

const loadReply = Effect.fn("connect.discord.loadReply")(function* (options: LoadOutgoingOptions) {
  const db = yield* PrismaService;

  const reply = yield* db.teamMessageBoardPostComment
    .findUnique({
      where: { id: options.delivery.sourceRowId, ...PUBLISHED_COMMENT },
      select: SOURCE_REPLY_SELECT,
    })
    .pipe(
      Effect.map((row) =>
        Option.flatMap(Option.fromNullable(row), ({ post, ...filed }) =>
          Option.map(Option.fromNullable(post), (root) => ({ ...filed, post: root })),
        ),
      ),
    );

  if (Option.exists(reply, ({ streamEntry }) => streamEntry !== null)) {
    return Either.left(CONNECT_CHAT_MESSAGE_CODE);
  }

  return decide({
    options,
    source: Option.map(reply, (row) => ({
      internal: row.internal,
      rootAppStreamId: row.post.appStreamId,
      authorKind: row.author.kind,
      rootAuthorKind: row.post.author.kind,
      registeredOriginPeerId: Option.fromNullable(row.connectReplica?.object.originPeerId),
    })),
    outgoing: Option.map(reply, (row) => ({
      kind: "reply" as const,
      originRowId: row.id,
      rootPostId: row.post.id,
      repliesToId: row.repliesToId,
      title: Option.none(),
      content: row.content,
      author: row.author,
      rootAuthor: discordPerson(row.post.author),
      repliesTo: Option.map(Option.fromNullable(row.repliesTo), ({ author }) =>
        discordPerson(author),
      ),
    })),
  });
});

export const loadDiscordOutgoing = (options: LoadOutgoingOptions) =>
  Effect.if(options.delivery.objectKind === "post", {
    onTrue: () => loadPost(options),
    onFalse: () => loadReply(options),
  });
