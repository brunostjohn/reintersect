import type { ReviewTransport } from "./types.ts";
import { CodingReviewEvent } from "@reintersect/effect/codingReview";
import { Effect, Option, Schema } from "effect";
import { API_URL } from "$lib/constants";
import { APIClient } from "$lib/effect/api";
import { ReintersectClientRuntime } from "$lib/effect/client";

const REVIEW_WATCH_REOPEN_MS = 5000;

interface ReviewWatchConnection {
  source: EventSource | undefined;
  reopen: ReturnType<typeof setTimeout> | undefined;
  stopped: boolean;
}

export const LIVE_REVIEW_TRANSPORT: ReviewTransport = {
  review: ({ conversationId, scope, commit, repositoryId, known }, signal) =>
    ReintersectClientRuntime.runPromise(
      Effect.flatMap(APIClient, (client) =>
        client.Chat.codingReview({
          path: { id: conversationId },
          urlParams: { scope, commit, repositoryId, known },
        }),
      ).pipe(Effect.withSpan("agents.review.load")),
      { signal },
    ),
  patches: ({ conversationId, scope, commit, repositoryId, files }, signal) =>
    ReintersectClientRuntime.runPromise(
      Effect.flatMap(APIClient, (client) =>
        client.Chat.codingReviewPatches({
          path: { id: conversationId },
          payload: { scope, commit, repositoryId, files },
        }),
      ).pipe(Effect.withSpan("agents.review.patches")),
      { signal },
    ),
  file: ({ conversationId, ...urlParams }, signal) =>
    ReintersectClientRuntime.runPromise(
      Effect.flatMap(APIClient, (client) =>
        client.Chat.codingReviewFile({ path: { id: conversationId }, urlParams }),
      ).pipe(Effect.withSpan("agents.review.file")),
      { signal },
    ),
  wake: (conversationId) =>
    ReintersectClientRuntime.runPromise(
      Effect.flatMap(APIClient, (client) =>
        client.Chat.codingSandboxWake({ path: { id: conversationId } }),
      ).pipe(Effect.withSpan("agents.review.wake")),
    ),
  watch: ({ conversationId, repositoryId }, { onEvent, onDrop }) => {
    const query = repositoryId === undefined ? "" : `?${new URLSearchParams({ repositoryId })}`;
    const url = `${API_URL}/chat/${encodeURIComponent(conversationId)}/review/events${query}`;
    const connection: ReviewWatchConnection = {
      source: undefined,
      reopen: undefined,
      stopped: false,
    };
    const open = () => {
      const source = new EventSource(url, { withCredentials: true });

      connection.source = source;
      source.onmessage = ({ data }) =>
        Option.map(Schema.decodeUnknownOption(Schema.parseJson(CodingReviewEvent))(data), onEvent);
      source.onerror = () => {
        onDrop();

        if (source.readyState !== EventSource.CLOSED || connection.stopped) return;

        connection.reopen = setTimeout(open, REVIEW_WATCH_REOPEN_MS);
      };
    };

    open();

    return () => {
      connection.stopped = true;
      clearTimeout(connection.reopen);
      connection.source?.close();
    };
  },
};
