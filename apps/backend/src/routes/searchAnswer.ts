import { HttpApiBuilder, HttpServerResponse } from "@effect/platform";
import { AgentMemory } from "@reintersect/agent-memory";
import {
  resolveSubscriptionRoute,
  subscriptionRoutingEnabled,
} from "@reintersect/background-jobs/memory";
import { AiObservabilityFromConfig } from "@reintersect/effect/services";
import { Effect, Layer, Option } from "effect";
import { Api } from "#api";
import { memoryExtrasEnabled } from "#memoryExtrasFlag";
import { CurrentPaid, PaidMiddlewareLive } from "#middleware/index";
import { searchSettledHandler } from "#routes/searchSettled";
import { searchAnswerText } from "#searchAnswer/generation";
import { searchAnswerRetrieval } from "#searchAnswer/retrieval";

const nothingToAnswer = HttpServerResponse.empty({ status: 204 });

export const searchAnswerHandler = HttpApiBuilder.handler(
  Api,
  "Search",
  "searchAnswer",
  Effect.fn("search.answer")(
    function* ({ payload: { query } }) {
      const { member, org, user } = yield* CurrentPaid;

      const extrasEnabled = yield* memoryExtrasEnabled({ org, user });
      const routingEnabled = yield* subscriptionRoutingEnabled;

      if (!(extrasEnabled && routingEnabled)) return nothingToAnswer;

      const { route } = yield* resolveSubscriptionRoute({
        turnModelId: undefined,
        turnProvider: undefined,
        userId: user.id,
      });

      if (route.kind !== "subscription") return nothingToAnswer;

      const sources = yield* searchAnswerRetrieval({
        memberId: member.id,
        orgId: org.id,
        query,
        userId: user.id,
      });

      if (sources.facts.length === 0 && sources.passages.length === 0) return nothingToAnswer;

      const answer = yield* searchAnswerText({ orgId: org.id, query, route, sources });

      if (Option.isNone(answer)) return nothingToAnswer;

      yield* Effect.annotateCurrentSpan({
        "search.answer.citations": answer.value.citations.length,
        "search.answer.facts": sources.facts.length,
        "search.answer.member_id": member.id,
        "search.answer.model_provider": route.modelProvider,
        "search.answer.passages": sources.passages.length,
        "search.answer.people": sources.people.length,
      });

      return answer.value;
    },
    (effect) =>
      effect.pipe(
        Effect.catchAll((error) =>
          Effect.logWarning("The search answer could not be produced", error).pipe(
            Effect.as(nothingToAnswer),
          ),
        ),
      ),
  ),
);

export const SearchApiLive = HttpApiBuilder.group(Api, "Search", (handlers) =>
  handlers
    .handle("searchAnswer", searchAnswerHandler)
    .handle("searchSettled", searchSettledHandler),
).pipe(
  Layer.provide(PaidMiddlewareLive),
  Layer.provide(AgentMemory.DefaultWithoutDependencies),
  Layer.provide(AiObservabilityFromConfig),
);
