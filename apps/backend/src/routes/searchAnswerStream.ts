import { HttpApiBuilder, HttpServerResponse } from "@effect/platform";
import { toSSEStream } from "@reintersect/effect/utils";
import { Clock, Effect, Option, Stream } from "effect";
import { Api } from "#api";
import { CurrentPaid } from "#middleware/index";
import { searchAnswerEvents } from "#searchAnswer/events";
import { prepareSearchAnswer } from "#searchAnswer/prepare";

const SEARCH_ANSWER_EVENT_HEADERS = { "Cache-Control": "no-cache", "X-Accel-Buffering": "no" };

const nothingToAnswer = HttpServerResponse.empty({ status: 204 });

export const searchAnswerStreamHandler = HttpApiBuilder.handler(
  Api,
  "Search",
  "searchAnswerStream",
  Effect.fn("search.answer.stream")(
    function* ({ payload: { query } }) {
      const { member, org, user } = yield* CurrentPaid;

      const receivedAt = yield* Clock.currentTimeMillis;
      const prepared = yield* prepareSearchAnswer({ memberId: member.id, org, query, user });

      if (Option.isNone(prepared)) return nothingToAnswer;

      const events = searchAnswerEvents({ ...prepared.value, orgId: org.id, query, receivedAt });
      const context = yield* Effect.context<Stream.Stream.Context<typeof events>>();

      return HttpServerResponse.stream(toSSEStream(Stream.provideContext(events, context)), {
        contentType: "text/event-stream",
        headers: SEARCH_ANSWER_EVENT_HEADERS,
      });
    },
    (effect) =>
      effect.pipe(
        Effect.catchAll((error) =>
          Effect.logWarning("The streamed search answer could not start", error).pipe(
            Effect.as(nothingToAnswer),
          ),
        ),
      ),
  ),
);
