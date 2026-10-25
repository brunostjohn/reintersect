import type { ActorIdentityRow } from "@reintersect/database";
import type { Prisma } from "@reintersect/database/generatedClient";
import type { JSONContent } from "@tiptap/core";
import type { PolicySource } from "#connect/policy";
import type { ApplyConnection } from "#connect/reintersect/types";
import type { ApplyDeliveryOptions } from "#connect/types";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { connectConversationUrl, connectViewUrl } from "@reintersect/effect/schema";
import { actorIdentity, deriveConnectKey, shareUrl } from "@reintersect/effect/utils";
import { documentNode, paragraphNode, textNode } from "@reintersect/tiptap/isomorphic";
import { Effect, Either, Match, Option, pipe } from "effect";
import { deliveryPolicy } from "#connect/policy";
import { CONNECT_CHAT_CONVERSATION_CODE, CONNECT_CHAT_MESSAGE_CODE } from "#connect/types";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

export interface Outgoing {
  readonly kind: "post" | "reply" | "message";
  readonly originRowId: string;
  readonly rootPostId: string | null;
  readonly repliesToId: string | null;
  readonly title: Option.Option<JSONContent>;
  readonly content: JSONContent;
  readonly author: ActorIdentityRow;
}

const ORIGIN_SELECT = { select: { object: { select: { originPeerId: true } } } } as const;

const SOURCE_POST_SELECT = {
  id: true,
  title: true,
  content: true,
  appStreamId: true,
  fromChat: true,
  author: { select: ACTOR_IDENTITY_SELECT },
  connectReplica: ORIGIN_SELECT,
} satisfies Prisma.TeamMessageBoardPostSelect;

const SOURCE_REPLY_SELECT = {
  id: true,
  content: true,
  internal: true,
  repliesToId: true,
  post: { select: { id: true, appStreamId: true, author: { select: { kind: true } } } },
  repliesTo: { select: { author: { select: ACTOR_IDENTITY_SELECT } } },
  author: { select: ACTOR_IDENTITY_SELECT },
  connectReplica: ORIGIN_SELECT,
  streamEntry: { select: { id: true } },
} satisfies Prisma.TeamMessageBoardPostCommentSelect;

type LoadOutgoingOptions = Pick<ApplyDeliveryOptions, "delivery" | "sourcePeer">;

interface DecideOptions {
  readonly options: LoadOutgoingOptions;
  readonly source: Option.Option<PolicySource>;
  readonly outgoing: Option.Option<Outgoing>;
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
    Match.withReturnType<Either.Either<Outgoing, string>>(),
    Match.tagsExhaustive({
      skip: ({ reason }) => Either.left(reason),
      apply: () => Either.fromOption(outgoing, () => "source_missing"),
    }),
  );

export const withReplyingTo = (content: JSONContent, repliedToName: Option.Option<string>) =>
  Option.match(repliedToName, {
    onNone: () => content,
    onSome: (name) =>
      documentNode([
        paragraphNode([textNode(`Replying to ${name}`, [{ type: "italic" }])]),
        ...(content.content ?? []),
      ]),
  });

const loadPost = Effect.fn("connect.slack.loadPost")(function* (options: LoadOutgoingOptions) {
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
    })),
  });
});

const loadReply = Effect.fn("connect.slack.loadReply")(function* (options: LoadOutgoingOptions) {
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
      content: withReplyingTo(
        row.content,
        Option.map(Option.fromNullable(row.repliesTo), ({ author }) => actorIdentity(author).name),
      ),
      author: row.author,
    })),
  });
});

export const loadOutgoing = (options: LoadOutgoingOptions) =>
  Effect.if(options.delivery.objectKind === "post", {
    onTrue: () => loadPost(options),
    onFalse: () => loadReply(options),
  });

export interface ConversationViewUrlOptions {
  readonly connection: ApplyConnection;
  readonly sourcePeerId: string;
  readonly rootPostId: string | null;
}

interface HostMirrorPostIdOptions {
  readonly connection: ApplyConnection;
  readonly rootPostId: string;
}

export const hostMirrorPostId = Effect.fn("connect.slack.hostMirrorPostId")(function* ({
  connection,
  rootPostId,
}: HostMirrorPostIdOptions) {
  const db = yield* PrismaService;

  const source = yield* db.connectReplica.findUnique({
    where: { postId: rootPostId },
    select: { objectId: true },
  });
  const key = Option.all({
    objectId: Option.map(Option.fromNullable(source), ({ objectId }) => objectId),
    peerId: Option.fromNullable(connection.hostPeerId),
  });
  const host = yield* Effect.transposeMapOption(key, (objectId_peerId) =>
    db.connectReplica.findUnique({ where: { objectId_peerId }, select: { postId: true } }),
  );

  return pipe(
    host,
    Option.flatMap(Option.fromNullable),
    Option.flatMap(({ postId }) => Option.fromNullable(postId)),
  );
});

export const conversationViewUrl = Effect.fn("connect.slack.conversationViewUrl")(function* ({
  connection,
  sourcePeerId,
  rootPostId,
}: ConversationViewUrlOptions) {
  const key = deriveConnectKey({ nonce: connection.linkNonce, connectionId: connection.id });
  const hostPostId = yield* Effect.transposeMapOption(Option.fromNullable(rootPostId), (postId) =>
    Effect.if(sourcePeerId === connection.hostPeerId, {
      onTrue: () => Effect.succeedSome(postId),
      onFalse: () => hostMirrorPostId({ connection, rootPostId: postId }),
    }),
  ).pipe(Effect.map(Option.flatten));

  return Option.match(hostPostId, {
    onNone: () => connectViewUrl({ shareUrl, connectionId: connection.id, key }),
    onSome: (postId) =>
      connectConversationUrl({ shareUrl, connectionId: connection.id, key, postId }),
  });
});
