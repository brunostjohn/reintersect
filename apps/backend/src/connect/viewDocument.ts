import type {
  ViewerCallTarget,
  ViewerDecisionTarget,
  ViewerDocumentScope,
  ViewerMessageTarget,
} from "@reintersect/tiptap/server";
import type { JSONContent } from "@tiptap/core";
import type { ViewCallRef } from "./viewCallRefs";
import type { ViewContext } from "./viewContext";
import { PrismaService } from "@reintersect/database";
import {
  quotedVideoIds,
  referencedAgentIds,
  referencedCallIds,
  referencedConversationIds,
  referencedDecisionIds,
  referencedMessageIds,
} from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, HashSet, Option, pipe } from "effect";
import { DbError } from "#errors/index";
import { findViewCallRefs } from "./viewCallRefs";
import { loadVisibleFiles } from "./viewFiles";
import { loadViewMessageRefs } from "./viewMessageRefs";
import { loadViewPublicTargets } from "./viewPublicTargets";
import { visibleCommentWhere, visibleDecisionWhere, visiblePostsWhere } from "./viewVisibility";

const scopeFailure = () => new DbError({ message: "Failed to check the shared references" });

interface ViewerCallTargetOptions {
  readonly context: ViewContext;
  readonly ref: ViewCallRef;
}

const viewerCallTarget = ({ context, ref }: ViewerCallTargetOptions) =>
  Option.map(
    context.links.callUrl(ref),
    (url) =>
      ({
        callId: ref.originCallId,
        postId: ref.postId,
        teamSlug: context.circle.slug,
        title: ref.title,
        url,
      }) satisfies ViewerCallTarget,
  );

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
  const { conversationUrl } = context.links;
  const ids = referencedConversationIds(documents);
  const videoIds = quotedVideoIds(documents);
  const callIds = referencedCallIds(documents);
  const decisionIds = referencedDecisionIds(documents);
  const messageIds = referencedMessageIds(documents);

  if (
    !(
      Array.isNonEmptyReadonlyArray(ids) ||
      Array.isNonEmptyReadonlyArray(videoIds) ||
      Array.isNonEmptyReadonlyArray(callIds) ||
      Array.isNonEmptyReadonlyArray(decisionIds) ||
      Array.isNonEmptyReadonlyArray(messageIds) ||
      Array.isNonEmptyReadonlyArray(referencedAgentIds(documents))
    )
  ) {
    return {
      teamId,
      sharedIds: HashSet.empty<string>(),
      calls: HashMap.empty<string, ViewerCallTarget>(),
      decisions: HashMap.empty<string, ViewerDecisionTarget>(),
      messages: HashMap.empty<string, ViewerMessageTarget>(),
      conversationUrl,
    } satisfies ViewerDocumentScope;
  }

  const [posts, replies, videos, callRefs, decisions, messages, publicLinks] = yield* Effect.all(
    [
      db.teamMessageBoardPost
        .findMany({
          where: { id: { in: ids }, ...visiblePostsWhere(visibility) },
          select: { id: true },
        })
        .pipe(Effect.mapError(scopeFailure)),
      db.teamMessageBoardPostComment
        .findMany({
          where: { id: { in: ids }, ...visibleCommentWhere(visibility) },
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
            ...visibleDecisionWhere(visibility),
          },
          select: { id: true, postId: true, titleText: true },
        })
        .pipe(Effect.mapError(scopeFailure)),
      loadViewMessageRefs({ context, messageIds }),
      loadViewPublicTargets({ orgId, documents }),
    ],
    { concurrency: 6 },
  );

  const refsById = HashMap.fromIterable(
    Array.flatMap(callRefs, (ref) => [[ref.id, ref] as const, [ref.originCallId, ref] as const]),
  );

  return {
    teamId,
    sharedIds: HashSet.fromIterable([
      ...Array.map([...posts, ...replies], ({ id }) => id),
      ...HashMap.keys(videos),
      ...HashMap.keys(messages),
    ]),
    calls: HashMap.fromIterable(
      Array.filterMap(callIds, (id) =>
        pipe(
          HashMap.get(refsById, id),
          Option.flatMap((ref) => viewerCallTarget({ context, ref })),
          Option.map((target) => [id, target] as const),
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
    messages,
    publicLinks,
    conversationUrl,
  } satisfies ViewerDocumentScope;
});
