import {
  BackgroundJobs,
  SEARCH_SYNC_JOB_OPTIONS,
  searchSyncDeduplication,
} from "@reintersect/background-jobs";
import { Effect } from "effect";

const searchSyncOptions = (dedupeKey: string) => ({
  ...SEARCH_SYNC_JOB_OPTIONS,
  deduplication: searchSyncDeduplication(dedupeKey),
});

type SearchSyncJob = BackgroundJobs["scheduleJob"] extends (
  ...args: infer Args extends ReadonlyArray<unknown>
) => unknown
  ? Args
  : never;

const scheduleSearchSync = (label: string, job: SearchSyncJob) =>
  BackgroundJobs.pipe(
    Effect.flatMap((schedule) => schedule(...job)),
    Effect.catchAll((cause) =>
      Effect.logError(`Failed to schedule ${label} search sync`, { cause, ...job[1].payload }),
    ),
  );

export const scheduleUserMembersSync = Effect.fn("search.scheduleUserMembersSync")(function* (
  userId: string,
) {
  yield* scheduleSearchSync("user member", [
    "sync-user-members-to-meilisearch",
    { payload: { userId }, ...searchSyncOptions(`user-members:${userId}`) },
  ]);
});

export const schedulePostSync = Effect.fn("search.schedulePostSync")(function* (postId: string) {
  yield* scheduleSearchSync("post", [
    "sync-post-to-meilisearch",
    { payload: { postId }, ...searchSyncOptions(`post:${postId}`) },
  ]);
});

export const schedulePostDecisionSync = Effect.fn("search.schedulePostDecisionSync")(function* (
  postId: string,
) {
  yield* scheduleSearchSync("post decision", [
    "sync-post-decision-to-meilisearch",
    { payload: { postId }, ...searchSyncOptions(`post-decision:${postId}`) },
  ]);
});

export const scheduleCommentSync = Effect.fn("search.scheduleCommentSync")(function* (
  commentId: string,
) {
  yield* scheduleSearchSync("comment", [
    "sync-comment-to-meilisearch",
    { payload: { commentId }, ...searchSyncOptions(`comment:${commentId}`) },
  ]);
});

export const scheduleCircleSync = Effect.fn("search.scheduleCircleSync")(function* (
  teamId: string,
) {
  yield* scheduleSearchSync("circle", [
    "sync-circle-to-meilisearch",
    { payload: { teamId }, ...searchSyncOptions(`circle:${teamId}`) },
  ]);
});

export const scheduleAssetSync = Effect.fn("search.scheduleAssetSync")(function* (
  fileUploadId: string,
) {
  yield* scheduleSearchSync("asset", [
    "sync-asset-to-meilisearch",
    { payload: { fileUploadId }, ...searchSyncOptions(`asset:${fileUploadId}`) },
  ]);
});

export interface LinkSyncReference {
  readonly externalRef: string;
  readonly organizationId: string;
}

export const scheduleLinkSync = Effect.fn("search.scheduleLinkSync")(function* ({
  externalRef,
  organizationId,
}: LinkSyncReference) {
  yield* scheduleSearchSync("link", [
    "sync-link-to-meilisearch",
    {
      payload: { externalRef, organizationId },
      ...searchSyncOptions(`link:${organizationId}:${externalRef}`),
    },
  ]);
});

export const scheduleConversationAssetsSync = Effect.fn("search.scheduleConversationAssetsSync")(
  function* (conversationId: string) {
    yield* scheduleSearchSync("conversation asset", [
      "sync-conversation-assets-to-meilisearch",
      {
        payload: { conversationId },
        ...searchSyncOptions(`conversation-assets:${conversationId}`),
      },
    ]);
  },
);

export const scheduleAgentConversationMessagesSync = Effect.fn(
  "search.scheduleAgentConversationMessagesSync",
)(function* (conversationId: string) {
  yield* scheduleSearchSync("agent message", [
    "sync-agent-conversation-messages-to-meilisearch",
    {
      payload: { conversationId },
      ...searchSyncOptions(`agent-messages:${conversationId}`),
    },
  ]);
});

export const scheduleMcpConnectorToolsSync = Effect.fn("search.scheduleMcpConnectorToolsSync")(
  function* (connectorIds: ReadonlyArray<string>) {
    yield* Effect.forEach(
      connectorIds,
      (connectorId) =>
        scheduleSearchSync("MCP connector tools", [
          "sync-mcp-connector-tools",
          { payload: { connectorId }, ...searchSyncOptions(`mcp-connector-tools:${connectorId}`) },
        ]),
      { discard: true },
    );
  },
);

export const scheduleAppObjectSync = Effect.fn("search.scheduleAppObjectSync")(function* (
  objectId: string,
) {
  yield* scheduleSearchSync("app object", [
    "sync-app-object-to-meilisearch",
    { payload: { objectId }, ...searchSyncOptions(`app-object:${objectId}`) },
  ]);
});
