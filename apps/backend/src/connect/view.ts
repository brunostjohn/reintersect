import type { ConnectViewTarget, ViewContext } from "./viewContext";
import { PrismaService } from "@reintersect/database";
import { sanitizeViewerDocument } from "@reintersect/tiptap/server";
import { Effect, HashMap, Option, Order } from "effect";
import { DbError } from "#errors/index";
import { loadViewPostCallIds } from "./viewCallRefs";
import { loadConversationOpening, loadMessageActivity } from "./viewChatConversations";
import { loadViewContext } from "./viewContext";
import { loadViewDocumentScope } from "./viewDocument";
import { loadViewParticipants } from "./viewPeople";
import { loadViewResources, viewFileIds } from "./viewResources";
import { toViewConversationBase, viewPostSelect } from "./viewSummary";
import { conversationNotFound, visiblePostsWhere, visibleRepliesWhere } from "./viewVisibility";

const dbFailure = (message: string) => () => new DbError({ message });

export interface ViewConversationForOptions {
  readonly context: ViewContext;
  readonly postId: string;
}

export const viewConversationFor = Effect.fn("connect.view.conversationFor")(function* ({
  context,
  postId,
}: ViewConversationForOptions) {
  const db = yield* PrismaService;

  const { visibility } = context;

  const post = yield* db.teamMessageBoardPost
    .findFirst({
      where: { id: postId, ...visiblePostsWhere(visibility) },
      select: { ...viewPostSelect(visibility.until), content: true },
    })
    .pipe(
      Effect.mapError(dbFailure("Failed to load the shared conversation")),
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () => Effect.fail(conversationNotFound())),
    );
  const [replies, participants, callIds, opening, messages] = yield* Effect.all(
    [
      db.teamMessageBoardPostComment
        .aggregate({
          where: visibleRepliesWhere({ visibility, postId }),
          _count: { _all: true },
          _max: { createdAt: true },
        })
        .pipe(Effect.mapError(dbFailure("Failed to count the shared replies"))),
      loadViewParticipants({ postIds: [postId], context }),
      loadViewPostCallIds({ visibility, postId }),
      loadConversationOpening({ context, postId }).pipe(Effect.when(() => post.fromChat)),
      loadMessageActivity({ context, postIds: [postId] }).pipe(Effect.when(() => post.fromChat)),
    ],
    { concurrency: 5 },
  );
  const activity = Option.match(Option.flatMap(messages, HashMap.get(postId)), {
    onNone: () => ({
      count: post.fromChat ? 0 : replies._count._all,
      latest: post.fromChat ? null : replies._max.createdAt,
    }),
    onSome: ({ count, latest }) => ({
      count: Math.max(count - 1, 0),
      latest: Option.getOrNull(latest),
    }),
  });

  const scope = yield* loadViewDocumentScope({
    context,
    documents: [post.content],
  });
  const content = sanitizeViewerDocument(scope, post.content);

  const resources = yield* loadViewResources({
    context,
    items: [
      {
        id: post.id,
        content,
        title: post.title,
        reactions: post.reactions,
        replica: post.connectReplica,
      },
    ],
    decisionIds: Option.toArray(Option.fromNullable(post.currentDecision?.id)),
    callIds,
  });

  const base = yield* toViewConversationBase({
    post,
    context,
    lastActivityAt: Order.max(Order.Date)(post.createdAt, activity.latest ?? post.createdAt),
    replyCount: activity.count,
    starter: Option.flatten(opening),
  });

  return {
    ...base,
    content,
    fileIds: viewFileIds({ content, files: resources.files }),
    callIds,
    participants: Option.getOrElse(HashMap.get(participants, postId), () => []),
    resources,
  };
});

export interface LoadViewConversationOptions extends ConnectViewTarget {
  readonly postId: string;
}

export const loadViewConversation = Effect.fn("connect.view.conversation")(function* ({
  postId,
  ...target
}: LoadViewConversationOptions) {
  const context = yield* loadViewContext(target);

  return yield* viewConversationFor({ context, postId });
});
