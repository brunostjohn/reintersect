import type { PublicLink } from "@reintersect/database/generatedClient";
import type { PublicPostPayload } from "@reintersect/effect/types";
import { PublicLinkUnavailableError } from "@reintersect/effect/errors";
import { Array, Effect, Option } from "effect";
import { viewConversationFor } from "#connect/view";
import { viewRepliesFor } from "#connect/viewReplies";
import { ViewWindowRequest } from "#connect/viewWindow";
import { publicViewContext } from "./viewContext";
import { publicLinkMedia, withoutVideoPlayback } from "./viewMedia";

const PUBLIC_POST_REPLY_LIMIT = 1000;

const PAGE_EVENT_KINDS: ReadonlyArray<string> = ["postResolved", "postDecisionUpdated"];

export interface BuildPostSnapshotOptions {
  readonly link: Pick<PublicLink, "postId" | "includeReplies">;
  readonly token: string;
}

export const buildPostSnapshot = Effect.fn("publicLinks.snapshot.post")(function* ({
  link,
  token,
}: BuildPostSnapshotOptions) {
  const postId = yield* Option.fromNullable(link.postId).pipe(
    Effect.catchTag("NoSuchElementException", () => new PublicLinkUnavailableError()),
  );
  const context = yield* publicViewContext({
    kind: "post",
    postId,
    includeReplies: link.includeReplies,
    token,
  });

  const conversation = yield* viewConversationFor({ context, postId });
  const page = yield* Effect.when(
    viewRepliesFor({
      context,
      postId,
      request: ViewWindowRequest.Head(),
      limit: PUBLIC_POST_REPLY_LIMIT,
    }),
    () => link.includeReplies,
  );

  const replies = Option.map(page, ({ items, resources }) => ({
    items: Array.filter(
      items,
      (item) => item.kind === "reply" || Array.contains(PAGE_EVENT_KINDS, item.eventKind),
    ),
    previousCursor: null,
    nextCursor: null,
    anchorId: null,
    resources: withoutVideoPlayback(resources),
  }));
  const replyRows = Option.match(replies, {
    onNone: () => [],
    onSome: ({ items }) => Array.flatMap(items, (item) => (item.kind === "reply" ? [item] : [])),
  });

  const payload = {
    conversation: {
      ...conversation,
      replyCount: replyRows.length,
      participants: Array.filter(conversation.participants, ({ id }) =>
        Array.some(replyRows, ({ author }) => author.id === id),
      ),
      callIds: [],
      resources: withoutVideoPlayback(conversation.resources),
    },
    replies: Option.getOrNull(replies),
  } satisfies PublicPostPayload;

  return {
    payload,
    media: publicLinkMedia([
      conversation.resources,
      ...Option.toArray(Option.map(page, ({ resources }) => resources)),
    ]),
  };
});
