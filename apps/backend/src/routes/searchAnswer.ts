import { HttpApiBuilder, HttpServerResponse } from "@effect/platform";
import { AgentMemory } from "@reintersect/agent-memory";
import { AiObservabilityFromConfig } from "@reintersect/effect/services";
import { Effect, Layer, Option } from "effect";
import { Api } from "#api";
import { CurrentPaid, PaidMiddlewareLive } from "#middleware/index";
import { searchAnswerStreamHandler } from "#routes/searchAnswerStream";
import { searchSettledHandler } from "#routes/searchSettled";
import { searchAnswerText } from "#searchAnswer/generation";
import { prepareSearchAnswer } from "#searchAnswer/prepare";

const nothingToAnswer = HttpServerResponse.empty({ status: 204 });

export const searchAnswerHandler = HttpApiBuilder.handler(
  Api,
  "Search",
  "searchAnswer",
  Effect.fn("search.answer")(
    function* ({ payload: { query } }) {
      const { member, org, user } = yield* CurrentPaid;

      const prepared = yield* prepareSearchAnswer({ memberId: member.id, org, query, user });

      if (Option.isNone(prepared)) return nothingToAnswer;

      const answer = yield* searchAnswerText({ ...prepared.value, orgId: org.id, query });

      return Option.getOrElse(answer, () => nothingToAnswer);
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
    .handle("searchAnswerStream", searchAnswerStreamHandler)
    .handle("searchSettled", searchSettledHandler),
).pipe(
  Layer.provide(PaidMiddlewareLive),
  Layer.provide(AgentMemory.DefaultWithoutDependencies),
  Layer.provide(AiObservabilityFromConfig),
);
