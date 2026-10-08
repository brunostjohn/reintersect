import type { ReviewTransport, ReviewWatchListener } from "./types";
import { Effect } from "effect";
import { fetch as expoFetch } from "expo/fetch";
import { auth } from "@/lib/auth";
import { API_URL } from "@/lib/constants";
import { APIClient } from "@/lib/effect/api";
import { ReintersectClientRuntime } from "@/lib/effect/client";
import { reviewEvents, splitSseFrames } from "./reviewSse";

const REVIEW_WATCH_REOPEN_MS = 5000;

interface WatchConnection {
  controller: AbortController | undefined;
  reopen: ReturnType<typeof setTimeout> | undefined;
  stopped: boolean;
}

const readEvents = async (url: string, signal: AbortSignal, { onEvent }: ReviewWatchListener) => {
  const response = await expoFetch(url, {
    headers: {
      accept: "text/event-stream",
      cookie: auth.getCookie(),
      "x-reintersect-product": "mobile",
    },
    signal,
  });
  const reader = response.ok ? response.body?.getReader() : undefined;

  if (reader === undefined) return;

  const decoder = new TextDecoder();
  const buffer = { value: "" };

  for (;;) {
    const { done, value } = await reader.read();

    if (done) return;

    const { data, rest } = splitSseFrames(buffer.value + decoder.decode(value, { stream: true }));

    buffer.value = rest;
    for (const event of reviewEvents(data)) onEvent(event);
  }
};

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
  wake: (conversationId) =>
    ReintersectClientRuntime.runPromise(
      Effect.flatMap(APIClient, (client) =>
        client.Chat.codingSandboxWake({ path: { id: conversationId } }),
      ).pipe(Effect.withSpan("agents.review.wake")),
    ),
  watch: ({ conversationId, repositoryId }, listener) => {
    const query = repositoryId === undefined ? "" : `?${new URLSearchParams({ repositoryId })}`;
    const url = `${API_URL}/chat/${encodeURIComponent(conversationId)}/review/events${query}`;
    const connection: WatchConnection = {
      controller: undefined,
      reopen: undefined,
      stopped: false,
    };
    const open = () => {
      const controller = new AbortController();

      connection.controller = controller;
      void readEvents(url, controller.signal, listener)
        .catch(() => undefined)
        .then(() => {
          if (connection.stopped || controller.signal.aborted) return;

          listener.onDrop();
          connection.reopen = setTimeout(open, REVIEW_WATCH_REOPEN_MS);
        });
    };

    open();

    return () => {
      connection.stopped = true;
      clearTimeout(connection.reopen);
      connection.controller?.abort();
    };
  },
};
