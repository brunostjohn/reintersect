import type { ConnectViewChatPage } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import type { ConnectViewTarget, ViewContext } from "./viewContext";
import type { ViewWindowRequest } from "./viewWindow";
import { PrismaService } from "@reintersect/database";
import { sanitizeViewerDocument } from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, Option } from "effect";
import { DbError } from "#errors/index";
import { renderableDocument } from "./viewChatContent";
import { loadReplyActivity, loadStreamConversations } from "./viewChatConversations";
import { replyTargetId, toViewChatRow } from "./viewChatRows";
import { loadReplyTargets } from "./viewChatTargets";
import { encodeStreamCursor, loadStreamWindow } from "./viewChatWindow";
import { loadViewContext } from "./viewContext";
import { loadViewDocumentScope } from "./viewDocument";
import { loadViewResources } from "./viewResources";
import { conversationNotFound, visiblePostsWhere } from "./viewVisibility";
import { windowAnchorId, windowCursors } from "./viewWindow";

interface KeyedDocument {
  readonly id: string;
  readonly content: JSONContent;
}

export interface ViewChatForOptions {
  readonly context: ViewContext;
  readonly request: ViewWindowRequest;
  readonly limit: number;
  readonly conversationId: Option.Option<string>;
}

export const viewChatFor = Effect.fn("connect.view.chatFor")(function* ({
  context,
  request,
  limit,
  conversationId,
}: ViewChatForOptions) {
  const db = yield* PrismaService;

  const { visibility } = context;

  yield* Effect.transposeMapOption(conversationId, (postId) =>
    db.teamMessageBoardPost.count({ where: { id: postId, ...visiblePostsWhere(visibility) } }).pipe(
      Effect.mapError(() => new DbError({ message: "Failed to load the shared conversation" })),
      Effect.filterOrFail((count) => count > 0, conversationNotFound),
    ),
  );

  const stream = yield* loadStreamWindow({
    scope: { visibility, conversationId },
    request,
    limit,
  });
  const messages = Array.filterMap(stream.items, ({ message }) => Option.fromNullable(message));
  const anchorPostIds = Array.filterMap(stream.items, ({ kind, postId }) =>
    Option.filter(Option.fromNullable(postId), () => kind === "conversation"),
  );

  const [targets, conversations, activity] = yield* Effect.all(
    [
      loadReplyTargets({ visibility, messageIds: Array.filterMap(messages, replyTargetId) }),
      loadStreamConversations({
        context,
        postIds: [
          ...anchorPostIds,
          ...Array.filterMap(messages, ({ postId }) => Option.fromNullable(postId)),
          ...Array.filterMap(stream.items, ({ call }) => Option.fromNullable(call?.postId)),
        ],
      }),
      loadReplyActivity({ context, postIds: anchorPostIds }),
    ],
    { concurrency: 3 },
  );

  const anchors = Array.filterMap(anchorPostIds, (postId) =>
    Option.map(
      HashMap.get(conversations, postId),
      ({ post }): KeyedDocument => ({ id: post.id, content: post.content }),
    ),
  );
  const quoted = Array.map(
    Array.fromIterable(HashMap.values(targets)),
    ({ id, content }): KeyedDocument => ({ id, content }),
  );
  const scope = yield* loadViewDocumentScope({
    context,
    documents: Array.map([...messages, ...anchors, ...quoted], ({ content }) => content),
  });
  const sanitize = ({ id, content }: KeyedDocument) =>
    Effect.map(
      renderableDocument(sanitizeViewerDocument(scope, content)),
      (document) => [id, document] as const,
    );

  const shown = yield* Effect.forEach([...messages, ...anchors], sanitize);
  const snippets = yield* Effect.forEach(quoted, sanitize);

  const contents = HashMap.fromIterable(shown);
  const sanitizedTargets = HashMap.fromIterable(snippets);

  const resources = yield* loadViewResources({
    context,
    items: Array.filterMap(messages, ({ id, reactions, connectReplica }) =>
      Option.map(HashMap.get(contents, id), (content) => ({
        id,
        content,
        title: null,
        reactions,
        replica: connectReplica,
      })),
    ),
    decisionIds: [],
    callIds: Array.filterMap(stream.items, ({ callId }) => Option.fromNullable(callId)),
  });
  const lookups = {
    context,
    contents,
    targets: HashMap.filterMap(targets, (target) =>
      Option.map(HashMap.get(sanitizedTargets, target.id), (content) => ({ ...target, content })),
    ),
    conversations,
    activity,
    resources,
  };

  return {
    items: Array.filterMap(stream.items, (entry) => toViewChatRow({ entry, lookups })),
    ...windowCursors(stream, encodeStreamCursor),
    anchorId: windowAnchorId(request),
    resources,
  } satisfies ConnectViewChatPage;
});

export interface LoadViewChatOptions extends ConnectViewTarget {
  readonly request: ViewWindowRequest;
  readonly limit: number;
  readonly conversationId: Option.Option<string>;
}

export const loadViewChat = Effect.fn("connect.view.chat")(function* ({
  request,
  limit,
  conversationId,
  ...target
}: LoadViewChatOptions) {
  const context = yield* loadViewContext(target);

  return yield* viewChatFor({ context, request, limit, conversationId });
});
