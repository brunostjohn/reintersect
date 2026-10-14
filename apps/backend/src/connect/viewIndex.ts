import type { ConnectViewTarget } from "./viewContext";
import type { ViewWindowRequest } from "./viewWindow";
import { PrismaService } from "@reintersect/database";
import { DESKTOP_REGIME, takeBlocksWithinHeight } from "@reintersect/tiptap/isomorphic";
import { sanitizeViewerDocument } from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, Option } from "effect";
import { DbError } from "#errors/index";
import { encodeActivityCursor, loadActivityWindow } from "./viewActivity";
import { loadConversationOpenings } from "./viewChatConversations";
import { loadViewContext } from "./viewContext";
import { loadViewDocumentScope } from "./viewDocument";
import { loadViewParticipants } from "./viewPeople";
import { loadViewResources } from "./viewResources";
import { toViewConversationBase, viewPostSelect } from "./viewSummary";
import { visiblePostsWhere } from "./viewVisibility";
import { windowAnchorId, windowCursors } from "./viewWindow";

export const VIEW_PREVIEW_HEIGHT_PX = 150;

export interface LoadViewConversationsOptions extends ConnectViewTarget {
  readonly request: ViewWindowRequest;
  readonly limit: number;
}

export const loadViewConversations = Effect.fn("connect.view.conversations")(function* ({
  request,
  limit,
  ...target
}: LoadViewConversationsOptions) {
  const db = yield* PrismaService;

  const context = yield* loadViewContext(target);
  const { visibility } = context;

  const activity = yield* loadActivityWindow({ visibility, request, limit });
  const postIds = Array.map(activity.items, ({ id }) => id);

  const [posts, participants, openings] = yield* Effect.all(
    [
      db.teamMessageBoardPost
        .findMany({
          where: { id: { in: postIds }, ...visiblePostsWhere(visibility) },
          select: { ...viewPostSelect(visibility.until), content: true },
        })
        .pipe(
          Effect.mapError(
            () => new DbError({ message: "Failed to load the shared conversations" }),
          ),
        ),
      loadViewParticipants({ postIds, context }),
      loadConversationOpenings({
        context,
        messageIds: Array.filterMap(activity.items, ({ openingId }) =>
          Option.fromNullable(openingId),
        ),
      }),
    ],
    { concurrency: 3 },
  );
  const previewed = Array.map(posts, (post) => {
    const opening = Option.filter(HashMap.get(openings, post.id), () => post.fromChat);
    const body = Option.match(opening, {
      onNone: () => post.content,
      onSome: ({ content }) => content,
    });

    return {
      post,
      opening,
      preview: takeBlocksWithinHeight(body, VIEW_PREVIEW_HEIGHT_PX, DESKTOP_REGIME) ?? body,
    };
  });

  const scope = yield* loadViewDocumentScope({
    context,
    documents: Array.map(previewed, ({ preview }) => preview),
  });
  const sanitized = Array.map(previewed, ({ preview, ...entry }) => ({
    ...entry,
    preview: sanitizeViewerDocument(scope, preview),
  }));
  const postsById = HashMap.fromIterable(
    Array.map(sanitized, (entry) => [entry.post.id, entry] as const),
  );

  const resources = yield* loadViewResources({
    context,
    items: Array.map(sanitized, ({ post, preview }) => ({
      id: post.id,
      content: preview,
      title: post.title,
      reactions: post.reactions,
      replica: post.connectReplica,
    })),
    decisionIds: [],
  });

  const items = yield* Effect.forEach(
    Array.filterMap(activity.items, (row) =>
      Option.map(HashMap.get(postsById, row.id), (entry) => ({ ...entry, row })),
    ),
    ({ post, preview, opening, row }) =>
      Effect.map(
        toViewConversationBase({
          post,
          context,
          lastActivityAt: new Date(row.lastActivityMs),
          replyCount: row.replyCount,
          starter: opening,
        }),
        (base) => ({
          ...base,
          preview,
          participants: Option.getOrElse(HashMap.get(participants, post.id), () => []),
        }),
      ),
    { concurrency: 8 },
  );
  const { previousCursor, nextCursor } = windowCursors(activity, encodeActivityCursor);

  return {
    items,
    olderCursor: nextCursor,
    newerCursor: previousCursor,
    anchorId: windowAnchorId(request),
    resources,
  };
});
