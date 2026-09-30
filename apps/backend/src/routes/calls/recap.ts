import type { PublicRecapQueries } from "@reintersect/effect/calls";
import type { PublicRecapQueryError } from "@reintersect/effect/errors";
import type { RedisClientService } from "@reintersect/effect/services";
import { HttpApiBuilder, HttpServerResponse } from "@effect/platform";
import {
  hashSecret,
  publicRecapStatusEvents,
  publicRecapStatusFrames,
  readPublicRecap,
  resolvePublicRecapEventsCall,
} from "@reintersect/effect/calls";
import { toUint8Stream } from "@reintersect/effect/utils";
import { Clock, Effect, Predicate, Stream } from "effect";
import { Api } from "#api";
import { DbError } from "#errors/index";
import { withCallInfrastructureErrors } from "./errors";
import { clientAddress, consumeCallRateLimit } from "./rateLimits";
import { recordCallRecapOpen } from "./recapData";

const RECAP_EVENTS_HEADERS = { "Cache-Control": "no-cache", "X-Accel-Buffering": "no" };

const withRecapQueryErrors = <A, E, R>(self: Effect.Effect<A, E | PublicRecapQueryError, R>) =>
  Effect.catchIf(
    self,
    (error): error is PublicRecapQueryError => Predicate.isTagged(error, "PublicRecapQueryError"),
    ({ operation }) =>
      Effect.fail(new DbError({ message: `The public recap could not be read (${operation})` })),
  );

export const CallRecapApiLive = HttpApiBuilder.group(Api, "CallRecap", (handlers) =>
  handlers
    .handle(
      "getCallRecap",
      Effect.fn("calls.recap.get")(function* ({ path: { token } }) {
        yield* consumeCallRateLimit({ rule: "recapRead", subject: hashSecret(token) });

        const nowMs = yield* Clock.currentTimeMillis;

        return yield* readPublicRecap({ token, nowMs });
      }, withRecapQueryErrors),
    )
    .handle(
      "getCallRecapEvents",
      Effect.fn("calls.recap.events")(function* ({ path: { token } }) {
        const address = yield* clientAddress;

        yield* consumeCallRateLimit({ rule: "recapEvents", subject: address });

        const nowMs = yield* Clock.currentTimeMillis;
        const callId = yield* resolvePublicRecapEventsCall({ token, nowMs });
        const context = yield* Effect.context<PublicRecapQueries | RedisClientService>();

        return HttpServerResponse.stream(
          publicRecapStatusEvents(callId).pipe(
            Stream.provideContext(context),
            publicRecapStatusFrames,
            toUint8Stream,
          ),
          { contentType: "text/event-stream", headers: RECAP_EVENTS_HEADERS },
        );
      }, withRecapQueryErrors),
    )
    .handle(
      "recordCallRecapOpen",
      Effect.fn("calls.recap.open")(function* ({ path: { token } }) {
        const address = yield* clientAddress;

        yield* consumeCallRateLimit({ rule: "recap", subject: address });

        const nowMs = yield* Clock.currentTimeMillis;

        yield* recordCallRecapOpen({ token, nowMs });
      }, withCallInfrastructureErrors),
    ),
);
