import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { JSONContent } from "@tiptap/core";
import { Array, Effect } from "effect";
import { StoriesCollabRPCClient } from "$lib/effect";
import { storyClientEditor } from "./storyClientEditor";
import { StoryCollabEvent } from "./storyCollabState";
import { STORY_TICKET_RETRY } from "./storyTicket";

const UNRECOVERABLE_SNAPSHOT_TAGS: ReadonlySet<string> = new Set([
  "StoryNotFoundError",
  "StoryLeakRefusedError",
  "UnauthorizedError",
]);

export const requestStoryViewSnapshot = Effect.fn("stories.collab.snapshot")(function* (
  storyId: string,
) {
  const client = yield* StoriesCollabRPCClient;

  const fields = yield* storyClientEditor(null);

  return yield* client.StoryViewSnapshot({ storyId, ...fields });
});

const refreshFailed = () => Effect.succeed(StoryCollabEvent.RefreshFailed());

export const storyRefreshOutcome = (storyId: string) =>
  requestStoryViewSnapshot(storyId).pipe(
    Effect.retry({
      schedule: STORY_TICKET_RETRY,
      while: ({ _tag }) => !UNRECOVERABLE_SNAPSHOT_TAGS.has(_tag),
    }),
    Effect.map((snapshot) => StoryCollabEvent.Refreshed({ snapshot })),
    Effect.catchTags({
      StoryNotFoundError: refreshFailed,
      StoryLeakRefusedError: refreshFailed,
      StoryOwnerUnavailableError: refreshFailed,
      DbError: refreshFailed,
      RpcClientError: refreshFailed,
      UnauthorizedError: refreshFailed,
      BetterAuthError: refreshFailed,
      RedisError: refreshFailed,
    }),
  );

export const storyJsonContent = (node: StoryNodeJson): JSONContent => ({
  type: node.type,
  ...(node.attrs === undefined ? {} : { attrs: { ...node.attrs } }),
  ...(node.content === undefined ? {} : { content: Array.map(node.content, storyJsonContent) }),
  ...(node.marks === undefined ? {} : { marks: Array.map(node.marks, (mark) => ({ ...mark })) }),
  ...(node.text === undefined ? {} : { text: node.text }),
});
