import type { PlacementRequest } from "@reintersect/chat-structuring/simulate";
import type { PipelineRun } from "#circleChat/types";
import { modelText } from "@reintersect/chat-structuring/contract";
import { buildIdf, cardDocument, tokenize } from "@reintersect/chat-structuring/scorer";
import { cascadePlacer, tfidfFactory } from "@reintersect/chat-structuring/simulate";
import { Array, Duration, Effect, Option } from "effect";
import { loadTaskRoute } from "#circleChat/route/config";
import { ProviderNotConfiguredError } from "#circleChat/route/errors";
import { callWithFallback } from "#circleChat/route/run";

const NAMED_TIERS = [0, 2, 3] as const;

export const TIER_TWO_SOURCE = "tier2:assign";

export const placementTier = (source: string) =>
  Option.getOrElse(
    Array.findFirst(NAMED_TIERS, (tier) => source.startsWith(`tier${tier}`)),
    (): number => 1,
  );

export const requestIdf = (request: Pick<PlacementRequest, "stream" | "lookahead" | "cards">) =>
  buildIdf([
    ...Array.map([...request.stream, ...request.lookahead], (message) =>
      tokenize(modelText(message), message.references),
    ),
    ...Array.map(request.cards, (card) => tokenize(cardDocument(card), card.references)),
  ]);

export const runCascadePipeline = Effect.fn("circleChat.place.cascade")(function* (
  request: PlacementRequest,
) {
  const route = yield* loadTaskRoute("link");

  const [elapsed, routed] = yield* Effect.timed(
    callWithFallback({
      route,
      call: (target) =>
        Effect.if(target.provider === "rules", {
          onTrue: () => cascadePlacer({ similarity: tfidfFactory(requestIdf(request)) })(request),
          onFalse: () =>
            Effect.fail(
              new ProviderNotConfiguredError({ provider: target.provider, task: "link" }),
            ),
        }),
    }),
  );

  return {
    pipeline: "cascade",
    call: {
      provider: routed.route.provider,
      model: Option.none(),
      promptVersion: Option.none(),
      costUsd: Option.none(),
      latencyMs: Duration.toMillis(elapsed),
      fallbackReason: Option.map(routed.unavailable, ({ provider }) => `${provider}_unavailable`),
    },
    result: { placements: routed.value.placements, escalated: routed.value.escalated },
    newConversations: [],
    failedIds: [],
    trace: {
      answers: new Map(),
      calls: [],
      scored: new Map(Array.map(routed.value.scored, (target) => [target.messageId, target])),
    },
  } satisfies PipelineRun;
});
