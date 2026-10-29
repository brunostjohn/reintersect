import type { ViewerResourceSource } from "@reintersect/connect-svelte/types";
import type { PublicLinkWire } from "./types";
import { Array, Match, Predicate } from "effect";

const snapshotResources = (link: PublicLinkWire) =>
  Match.value(link).pipe(
    Match.discriminatorsExhaustive("kind")({
      post: ({ payload }) =>
        Array.filter(
          [payload.conversation.resources, payload.replies?.resources],
          Predicate.isNotUndefined,
        ),
      decision: ({ payload }) => [payload.resources],
      agentChat: ({ payload }) => [payload.resources],
      passport: () => [],
      chatMessage: ({ payload }) => [payload.resources],
      chatConversation: ({ payload }) => [payload.resources],
      story: ({ payload }) => [payload.resources],
    }),
  );

export const snapshotSources = (link: PublicLinkWire) => [
  {
    pages: snapshotResources(link),
    status: "success",
    fetchStatus: "idle",
    error: undefined,
    refetch: () => undefined,
  } satisfies ViewerResourceSource,
];
