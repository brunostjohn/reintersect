import type {
  ViewerCallTarget,
  ViewerDecisionTarget,
  ViewerDocumentScope,
} from "@reintersect/tiptap/server";
import type { JSONContent } from "@tiptap/core";
import type { ViewCallRef } from "./viewCallRefs";
import type { ViewContext } from "./viewContext";
import { PrismaService } from "@reintersect/database";
import {
  connectCallAnchorId,
  connectCallRecapUrl,
  connectConversationUrl,
} from "@reintersect/effect/schema";
import { shareUrl } from "@reintersect/effect/utils";
import {
  quotedVideoIds,
  referencedCallIds,
  referencedConversationIds,
  referencedDecisionIds,
} from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, HashSet, Option } from "effect";
import { DbError } from "#errors/index";
import { findViewCallRefs } from "./viewCallRefs";
import { loadVisibleFiles } from "./viewFiles";
import { visibleDecisionWhere, visiblePostsWhere, visibleReplyWhere } from "./viewVisibility";

const scopeFailure = () => new DbError({ message: "Failed to check the shared references" });

interface ViewerCallTargetOptions {
  readonly context: ViewContext;
  readonly ref: ViewCallRef;
}

const viewerCallTarget = ({ context, ref }: ViewerCallTargetOptions) => {
  const conversation = {
    shareUrl,
    connectionId: context.connectionId,
    key: context.key,
    postId: ref.postId,
  };

  return {
    callId: ref.originCallId,
    postId: ref.postId,
    teamSlug: context.circle.slug,
    title: ref.title,
    url: ref.summaryReady
      ? connectCallRecapUrl({ ...conversation, callId: ref.originCallId })
      : `${connectConversationUrl(conversation)}#${connectCallAnchorId(ref.originCallId)}`,
  } satisfies ViewerCallTarget;
};

export interface LoadViewDocumentScopeOptions {
  readonly context: ViewContext;
  readonly documents: ReadonlyArray<JSONContent>;
}

export const loadViewDocumentScope = Effect.fn("connect.view.documentScope")(function* ({
  context,
  documents,
}: LoadViewDocumentScopeOptions) {
  const db = yield* PrismaService;

  const { visibility } = context;
  const { id: teamId, orgId } = context.circle;
  const conversationUrl = (postId: string) =>
    connectConversationUrl({
      shareUrl,
      connectionId: context.connectionId,
      key: context.key,
      postId,
    });
  const ids = referencedConversationIds(documents);
  const videoIds = quotedVideoIds(documents);
  const callIds = referencedCallIds(documents);
  const decisionIds = referencedDecisionIds(documents);

  if (
    !(
      Array.isNonEmptyReadonlyArray(ids) ||
      Array.isNonEmptyReadonlyArray(videoIds) ||
      Array.isNonEmptyReadonlyArray(callIds) ||
      Array.isNonEmptyReadonlyArray(decisionIds)
    )
  ) {
    return {
      teamId,
      sharedIds: HashSet.empty<string>(),
      calls: HashMap.empty<string, ViewerCallTarget>(),
      decisions: HashMap.empty<string, ViewerDecisionTarget>(),
      conversationUrl,
    } satisfies ViewerDocumentScope;
  }

  const [posts, replies, videos, callRefs, decisions] = yield* Effect.all(
    [
      db.teamMessageBoardPost
        .findMany({
          where: { id: { in: ids }, ...visiblePostsWhere(visibility) },
          select: { id: true },
        })
        .pipe(Effect.mapError(scopeFailure)),
      db.teamMessageBoardPostComment
        .findMany({
          where: { id: { in: ids }, ...visibleReplyWhere(visibility) },
          select: { id: true },
        })
        .pipe(Effect.mapError(scopeFailure)),
      loadVisibleFiles({ visibility, orgId, fileIds: videoIds }),
      findViewCallRefs({ visibility, ids: callIds }),
      db.teamMessageBoardPostDecision
        .findMany({
          where: {
            id: { in: decisionIds },
            post: visiblePostsWhere(visibility),
            ...visibleDecisionWhere(visibility.until),
          },
          select: { id: true, postId: true, titleText: true },
        })
        .pipe(Effect.mapError(scopeFailure)),
    ],
    { concurrency: 5 },
  );

  const refsById = HashMap.fromIterable(
    Array.flatMap(callRefs, (ref) => [[ref.id, ref] as const, [ref.originCallId, ref] as const]),
  );

  return {
    teamId,
    sharedIds: HashSet.fromIterable([
      ...Array.map([...posts, ...replies], ({ id }) => id),
      ...HashMap.keys(videos),
    ]),
    calls: HashMap.fromIterable(
      Array.filterMap(callIds, (id) =>
        Option.map(
          HashMap.get(refsById, id),
          (ref) => [id, viewerCallTarget({ context, ref })] as const,
        ),
      ),
    ),
    decisions: HashMap.fromIterable(
      Array.map(
        decisions,
        ({ id, postId, titleText }) =>
          [id, { title: titleText, url: `${conversationUrl(postId)}#decision` }] as const,
      ),
    ),
    conversationUrl,
  } satisfies ViewerDocumentScope;
});
