import type { ConnectViewTarget, ViewContext } from "./viewContext";
import type { ViewWindowRequest } from "./viewWindow";
import { PrismaService } from "@reintersect/database";
import { sanitizeViewerDocument } from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, Option } from "effect";
import { DbError } from "#errors/index";
import { loadViewContext } from "./viewContext";
import { loadViewDocumentScope } from "./viewDocument";
import { loadViewResources } from "./viewResources";
import { threadEventCallId, toViewThreadItem } from "./viewThreadRows";
import { encodeThreadCursor, loadThreadWindow } from "./viewThreadWindow";
import { conversationNotFound, visiblePostsWhere } from "./viewVisibility";
import { windowAnchorId, windowCursors } from "./viewWindow";

const DECISION_EVENT_KINDS: ReadonlyArray<string> = ["postResolved", "postDecisionUpdated"];

export interface ViewRepliesForOptions {
  readonly context: ViewContext;
  readonly postId: string;
  readonly request: ViewWindowRequest;
  readonly limit: number;
}

export const viewRepliesFor = Effect.fn("connect.view.repliesFor")(function* ({
  context,
  postId,
  request,
  limit,
}: ViewRepliesForOptions) {
  const db = yield* PrismaService;

  const { visibility } = context;

  yield* db.teamMessageBoardPost
    .count({ where: { id: postId, ...visiblePostsWhere(visibility) } })
    .pipe(
      Effect.mapError(() => new DbError({ message: "Failed to load the shared conversation" })),
      Effect.filterOrFail((count) => count > 0, conversationNotFound),
    );

  const thread = yield* loadThreadWindow({ scope: { visibility, postId }, request, limit });
  const replies = Array.filterMap(thread.items, ({ reply }) => Option.fromNullable(reply));

  const scope = yield* loadViewDocumentScope({
    context,
    documents: Array.map(replies, ({ content }) => content),
  });
  const sanitized = Array.map(replies, (reply) => ({
    reply,
    content: sanitizeViewerDocument(scope, reply.content),
  }));

  const resources = yield* loadViewResources({
    context,
    items: Array.map(sanitized, ({ reply, content }) => ({
      id: reply.id,
      content,
      title: null,
      reactions: reply.reactions,
      replica: reply.connectReplica,
    })),
    decisionIds: Array.filterMap(thread.items, ({ kind, decisionId }) =>
      Option.filter(Option.fromNullable(decisionId), () =>
        Array.contains(DECISION_EVENT_KINDS, kind),
      ),
    ),
    callIds: Array.filterMap(thread.items, threadEventCallId),
  });
  const contents = HashMap.fromIterable(
    Array.map(sanitized, ({ reply, content }) => [reply.id, content] as const),
  );

  const items = yield* Effect.forEach(
    thread.items,
    (event) => toViewThreadItem({ event, context, contents, files: resources.files }),
    { concurrency: 8 },
  );

  return {
    items: Array.getSomes(items),
    ...windowCursors(thread, encodeThreadCursor),
    anchorId: windowAnchorId(request),
    resources,
  };
});

export interface LoadViewRepliesOptions extends ConnectViewTarget {
  readonly postId: string;
  readonly request: ViewWindowRequest;
  readonly limit: number;
}

export const loadViewReplies = Effect.fn("connect.view.replies")(function* ({
  postId,
  request,
  limit,
  ...target
}: LoadViewRepliesOptions) {
  const context = yield* loadViewContext(target);

  return yield* viewRepliesFor({ context, postId, request, limit });
});
