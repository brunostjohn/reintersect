import type { ActorKind, Prisma } from "@reintersect/database/generatedClient";
import type { ChatScopeContext } from "#connect/chat/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, Option } from "effect";
import { loadSharedIds } from "#connect/sharedScope";
import {
  CONNECT_MIRRORED_CHAT_MESSAGE_WHERE,
  connectReadableSince,
  connectReaderStart,
} from "#services/connectedCircles";

const LOCAL_CONVERSATION_AUTHOR_KINDS = [
  "app",
  "agent",
] as const satisfies ReadonlyArray<ActorKind>;

export interface ViewableWhereOptions {
  readonly teamId: string;
  readonly since: Option.Option<Date>;
}

export const crossingChatMessageWhere = ({ teamId, since }: ViewableWhereOptions) =>
  ({
    teamId,
    ...CONNECT_MIRRORED_CHAT_MESSAGE_WHERE,
    ...connectReadableSince(since),
    OR: [{ postId: null }, { post: { is: { appStreamId: null } } }],
  }) satisfies Prisma.TeamMessageBoardPostCommentWhereInput;

export const viewableConversationWhere = ({ teamId, since }: ViewableWhereOptions) =>
  ({
    teamId,
    appStreamId: null,
    mergedIntoPostId: null,
    OR: [
      {
        author: { kind: { notIn: [...LOCAL_CONVERSATION_AUTHOR_KINDS] } },
        ...connectReadableSince(since),
      },
      {
        fromChat: true,
        comments: {
          some: { ...CONNECT_MIRRORED_CHAT_MESSAGE_WHERE, ...connectReadableSince(since) },
        },
      },
    ],
  }) satisfies Prisma.TeamMessageBoardPostWhereInput;

const readableSince = ({ targetPeer }: ChatScopeContext) =>
  Option.some(connectReaderStart(targetPeer));

export interface ViewerSharedIdsOptions {
  readonly context: ChatScopeContext;
  readonly ids: ReadonlyArray<string>;
}

export const loadViewableIds = Effect.fn("connect.messages.viewableIds")(function* ({
  context,
  ids,
}: ViewerSharedIdsOptions) {
  const db = yield* PrismaService;

  const { connection, sourcePeer } = context;
  const { teamId } = sourcePeer;

  if (
    sourcePeer.id !== connection.hostPeerId ||
    teamId === null ||
    !Array.isNonEmptyReadonlyArray(ids)
  ) {
    return HashSet.empty<string>();
  }

  const since = readableSince(context);
  const [conversations, messages] = yield* Effect.all(
    [
      db.teamMessageBoardPost.findMany({
        where: { id: { in: [...ids] }, ...viewableConversationWhere({ teamId, since }) },
        select: { id: true },
      }),
      db.teamMessageBoardPostComment.findMany({
        where: { id: { in: [...ids] }, ...crossingChatMessageWhere({ teamId, since }) },
        select: { id: true },
      }),
    ],
    { concurrency: 2 },
  );

  return HashSet.fromIterable(Array.map([...conversations, ...messages], ({ id }) => id));
});

export const loadViewerSharedIds = Effect.fn("connect.messages.viewerSharedIds")(function* ({
  context,
  ids,
}: ViewerSharedIdsOptions) {
  const mirrored = yield* loadSharedIds({
    sourcePeer: context.sourcePeer,
    targetPeerId: context.targetPeer.id,
    ids,
  });
  const viewable = yield* loadViewableIds({ context, ids });

  return HashSet.union(mirrored, viewable);
});
