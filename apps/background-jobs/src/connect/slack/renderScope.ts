import type { Prisma } from "@reintersect/database/generatedClient";
import type { ViewerCallTarget, ViewerDocumentScope } from "@reintersect/tiptap/server";
import type { JSONContent } from "@tiptap/core";
import type { SlackDeliveryContext } from "#connect/slack/types";
import { PrismaService } from "@reintersect/database";
import { connectViewUrl, withConnectViewOpenedFrom } from "@reintersect/effect/schema";
import { deriveConnectKey, shareUrl } from "@reintersect/effect/utils";
import {
  quotedVideoIds,
  referencedConversationIds,
  referencedDecisionIds,
} from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, HashSet, Option, pipe } from "effect";
import { callViewUrl } from "#connect/calls/links";
import { loadSharedIds, loadSharedScope } from "#connect/sharedScope";
import { loadSlackMessageLinks, slackTeamDomain } from "#connect/slack/permalinks";
import { conversationViewUrl } from "#connect/slack/render";

export type SlackScopeContext = Pick<
  SlackDeliveryContext,
  "connection" | "sourcePeer" | "targetPeer" | "installationId" | "channelId"
>;

export const slackCardUrl = (url: string) => withConnectViewOpenedFrom({ url, from: "slack_card" });

export const connectionRootUrl = ({ connection }: SlackScopeContext) =>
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

export type SlackScopeDecision = Prisma.TeamMessageBoardPostDecisionGetPayload<{
  select: typeof SCOPE_DECISION_SELECT;
}>;

interface ScopeDocumentsOptions {
  readonly context: SlackScopeContext;
  readonly documents: ReadonlyArray<JSONContent>;
}

const sharedDecisions = Effect.fn("connect.slack.sharedDecisions")(function* ({
  context,
  documents,
}: ScopeDocumentsOptions) {
  const db = yield* PrismaService;

  const { sourcePeer, targetPeer } = context;
  const ids = referencedDecisionIds(documents);

  if (!Array.isNonEmptyReadonlyArray(ids) || sourcePeer.teamId === null) return [];

  const rows = yield* db.teamMessageBoardPostDecision.findMany({
    where: { id: { in: [...ids] }, crossable: true, post: { teamId: sourcePeer.teamId } },
    select: SCOPE_DECISION_SELECT,
  });
  const shared = yield* loadSharedIds({
    sourcePeer,
    targetPeerId: targetPeer.id,
    ids: Array.dedupe(Array.map(rows, ({ postId }) => postId)),
  });

  return Array.filter(rows, ({ postId }) => HashSet.has(shared, postId));
});

const sharedVideoIds = Effect.fn("connect.slack.sharedVideoIds")(function* ({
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
  const shared = yield* loadSharedIds({
    sourcePeer: context.sourcePeer,
    targetPeerId: context.targetPeer.id,
    ids: Array.map(located, ({ location }) => location),
  });

  return HashSet.fromIterable(
    Array.filterMap(located, ({ id, location }) =>
      Option.liftPredicate(id, () => HashSet.has(shared, location)),
    ),
  );
});

interface ViewerUrlsOptions {
  readonly context: SlackScopeContext;
  readonly postIds: ReadonlyArray<string>;
}

export const viewerConversationUrls = Effect.fn("connect.slack.viewerConversationUrls")(function* ({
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

export const loadSlackDocumentScope = Effect.fn("connect.slack.documentScope")(function* ({
  context,
  documents,
}: ScopeDocumentsOptions) {
  const db = yield* PrismaService;

  const { connection, sourcePeer, targetPeer } = context;
  const shared = yield* loadSharedScope({ sourcePeer, targetPeerId: targetPeer.id, documents });
  const decisions = yield* sharedDecisions({ context, documents });
  const videos = yield* sharedVideoIds({ context, documents });
  const domain = yield* slackTeamDomain(context.installationId);

  const conversationIds = Array.filter(referencedConversationIds(documents), (id) =>
    HashSet.has(shared.sharedIds, id),
  );
  const slackLinks = yield* loadSlackMessageLinks({
    sourcePeerId: sourcePeer.id,
    targetPeerId: targetPeer.id,
    channelId: context.channelId,
    domain,
    rowIds: conversationIds,
  });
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
        (url) => [id, { ...call, url: slackCardUrl(url) } satisfies ViewerCallTarget] as const,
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
      sharedIds: HashSet.union(shared.sharedIds, videos),
      calls: HashMap.fromIterable(calls),
      decisions: HashMap.fromIterable(
        Array.map(
          decisions,
          ({ id, postId, titleText }) =>
            [id, { title: titleText, url: slackCardUrl(`${viewerUrl(postId)}#decision`) }] as const,
        ),
      ),
      conversationUrl: (postId) =>
        Option.getOrElse(HashMap.get(slackLinks, postId), () => slackCardUrl(viewerUrl(postId))),
    } satisfies ViewerDocumentScope,
    decisions,
    slackLinks,
    viewerUrl,
  };
});
