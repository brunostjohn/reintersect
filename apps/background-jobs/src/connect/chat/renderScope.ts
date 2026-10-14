import type { Prisma } from "@reintersect/database/generatedClient";
import type { ViewerCallTarget, ViewerDocumentScope } from "@reintersect/tiptap/server";
import type { JSONContent } from "@tiptap/core";
import type { ChatScopeContext } from "#connect/chat/types";
import { PrismaService } from "@reintersect/database";
import { connectViewUrl } from "@reintersect/effect/schema";
import { deriveConnectKey, shareUrl } from "@reintersect/effect/utils";
import {
  quotedVideoIds,
  referencedConversationIds,
  referencedDecisionIds,
} from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, HashSet, Option, pipe } from "effect";
import { callViewUrl } from "#connect/calls/links";
import { loadViewableIds, loadViewerSharedIds } from "#connect/messages/viewable";
import { loadSharedScope } from "#connect/sharedScope";
import { conversationViewUrl } from "#connect/slack/render";

export const connectionRootUrl = ({ connection }: ChatScopeContext) =>
  connectViewUrl({
    shareUrl,
    connectionId: connection.id,
    key: deriveConnectKey({ nonce: connection.linkNonce, connectionId: connection.id }),
  });

const SCOPE_DECISION_SELECT = {
  id: true,
  postId: true,
  titleText: true,
  summaryText: true,
  createdAt: true,
  post: { select: { currentDecisionId: true } },
  participants: {
    where: { role: "action_owner" },
    orderBy: { rank: "asc" },
    select: {
      member: { select: { user: { select: { name: true, firstName: true, lastName: true } } } },
    },
  },
} satisfies Prisma.TeamMessageBoardPostDecisionSelect;

export type ChatScopeDecision = Prisma.TeamMessageBoardPostDecisionGetPayload<{
  select: typeof SCOPE_DECISION_SELECT;
}>;

interface ScopeDocumentsOptions {
  readonly context: ChatScopeContext;
  readonly documents: ReadonlyArray<JSONContent>;
}

const sharedDecisions = Effect.fn("connect.chat.sharedDecisions")(function* ({
  context,
  documents,
}: ScopeDocumentsOptions) {
  const db = yield* PrismaService;

  const { sourcePeer } = context;
  const ids = referencedDecisionIds(documents);

  if (!Array.isNonEmptyReadonlyArray(ids) || sourcePeer.teamId === null) return [];

  const rows = yield* db.teamMessageBoardPostDecision.findMany({
    where: { id: { in: [...ids] }, crossable: true, post: { teamId: sourcePeer.teamId } },
    select: SCOPE_DECISION_SELECT,
  });
  const shared = yield* loadViewerSharedIds({
    context,
    ids: Array.dedupe(Array.map(rows, ({ postId }) => postId)),
  });

  return Array.filter(rows, ({ postId }) => HashSet.has(shared, postId));
});

const sharedVideoIds = Effect.fn("connect.chat.sharedVideoIds")(function* ({
  context,
  documents,
}: ScopeDocumentsOptions) {
  const db = yield* PrismaService;

  const ids = quotedVideoIds(documents);

  if (!Array.isNonEmptyReadonlyArray(ids)) return HashSet.empty<string>();

  const files = yield* db.fileUpload.findMany({
    where: {
      id: { in: [...ids] },
      status: "Uploaded",
      uploadLocation: { in: ["Post", "Comment"] },
    },
    select: { id: true, locationId: true },
  });
  const located = Array.filterMap(files, ({ id, locationId }) =>
    Option.map(Option.fromNullable(locationId), (location) => ({ id, location })),
  );
  const shared = yield* loadViewerSharedIds({
    context,
    ids: Array.map(located, ({ location }) => location),
  });

  return HashSet.fromIterable(
    Array.filterMap(located, ({ id, location }) =>
      Option.liftPredicate(id, () => HashSet.has(shared, location)),
    ),
  );
});

interface ViewerUrlsOptions {
  readonly context: ChatScopeContext;
  readonly postIds: ReadonlyArray<string>;
}

export const viewerConversationUrls = Effect.fn("connect.chat.viewerConversationUrls")(function* ({
  context,
  postIds,
}: ViewerUrlsOptions) {
  const entries = yield* Effect.forEach(
    Array.dedupe(postIds),
    (rootPostId) =>
      Effect.map(
        conversationViewUrl({
          connection: context.connection,
          sourcePeerId: context.sourcePeer.id,
          rootPostId,
        }),
        (url) => [rootPostId, url] as const,
      ),
    { concurrency: 4 },
  );

  return HashMap.fromIterable(entries);
});

export interface ChatDocumentScopeOptions extends ScopeDocumentsOptions {
  readonly cardUrl: (url: string) => string;
}

export const loadChatDocumentScope = Effect.fn("connect.chat.documentScope")(function* ({
  context,
  documents,
  cardUrl,
}: ChatDocumentScopeOptions) {
  const db = yield* PrismaService;

  const { connection, sourcePeer, targetPeer } = context;
  const referenced = referencedConversationIds(documents);
  const shared = yield* loadSharedScope({ sourcePeer, targetPeerId: targetPeer.id, documents });
  const viewable = yield* loadViewableIds({ context, ids: referenced });
  const decisions = yield* sharedDecisions({ context, documents });
  const videos = yield* sharedVideoIds({ context, documents });

  const sharedIds = HashSet.union(shared.sharedIds, viewable);
  const conversationIds = Array.filter(referenced, (id) => HashSet.has(sharedIds, id));
  const posts = yield* db.teamMessageBoardPost.findMany({
    where: { id: { in: [...conversationIds] } },
    select: { id: true },
  });
  const viewerUrls = yield* viewerConversationUrls({
    context,
    postIds: [...Array.map(posts, ({ id }) => id), ...Array.map(decisions, ({ postId }) => postId)],
  });
  const calls = yield* Effect.forEach(
    HashMap.toEntries(shared.calls),
    ([id, call]) =>
      Effect.map(
        callViewUrl({
          connection,
          sourcePeerId: sourcePeer.id,
          call: { id: call.callId, postId: call.postId },
        }),
        (url) => [id, { ...call, url: cardUrl(url) } satisfies ViewerCallTarget] as const,
      ),
    { concurrency: 4 },
  );

  const viewerUrl = (postId: string) =>
    pipe(
      HashMap.get(viewerUrls, postId),
      Option.getOrElse(() => connectionRootUrl(context)),
    );

  return {
    scope: {
      teamId: shared.teamId,
      sharedIds: HashSet.union(sharedIds, videos),
      calls: HashMap.fromIterable(calls),
      decisions: HashMap.fromIterable(
        Array.map(
          decisions,
          ({ id, postId, titleText }) =>
            [id, { title: titleText, url: cardUrl(`${viewerUrl(postId)}#decision`) }] as const,
        ),
      ),
      conversationUrl: (postId) => cardUrl(viewerUrl(postId)),
    } satisfies ViewerDocumentScope,
    decisions,
    conversationIds,
  };
});
