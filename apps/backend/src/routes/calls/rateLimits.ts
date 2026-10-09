import { RateLimiter } from "@effect/experimental";
import { Headers, HttpServerRequest } from "@effect/platform";
import { RateLimitError } from "@reintersect/effect/errors";
import { Array, Config, Duration, Effect, Match, Option, pipe } from "effect";

export type CallRateLimitRule =
  | "enter"
  | "linkInfo"
  | "state"
  | "join"
  | "chat"
  | "recap"
  | "recapRead"
  | "recapEvents"
  | "recapSend"
  | "rsvp"
  | "rsvpRead"
  | "context"
  | "live"
  | "nudge"
  | "items"
  | "relationships"
  | "shareViewer"
  | "publicLinkRead"
  | "publicLinkFile"
  | "publicLinkOpen"
  | "publicLinkStart";

interface CallRateLimit {
  readonly limit: number;
  readonly window: Duration.Duration;
}

const CALL_RATE_LIMITS: Record<CallRateLimitRule, CallRateLimit> = {
  enter: { limit: 10, window: Duration.minutes(10) },
  linkInfo: { limit: 60, window: Duration.minutes(1) },
  state: { limit: 60, window: Duration.minutes(1) },
  join: { limit: 10, window: Duration.minutes(1) },
  chat: { limit: 30, window: Duration.minutes(1) },
  recap: { limit: 30, window: Duration.minutes(1) },
  recapRead: { limit: 120, window: Duration.minutes(1) },
  recapEvents: { limit: 20, window: Duration.minutes(1) },
  recapSend: { limit: 6, window: Duration.minutes(1) },
  rsvp: { limit: 30, window: Duration.minutes(1) },
  rsvpRead: { limit: 120, window: Duration.minutes(1) },
  context: { limit: 20, window: Duration.minutes(1) },
  live: { limit: 30, window: Duration.minutes(1) },
  nudge: { limit: 6, window: Duration.minutes(1) },
  items: { limit: 30, window: Duration.minutes(1) },
  relationships: { limit: 30, window: Duration.minutes(1) },
  shareViewer: { limit: 120, window: Duration.minutes(1) },
  publicLinkRead: { limit: 120, window: Duration.minutes(1) },
  publicLinkFile: { limit: 600, window: Duration.minutes(1) },
  publicLinkOpen: { limit: 30, window: Duration.minutes(1) },
  publicLinkStart: { limit: 20, window: Duration.hours(1) },
};

const UNKNOWN_CLIENT = "unknown";

const nearestForwardedAddress = (value: string) =>
  pipe(
    value.split(","),
    Array.last,
    Option.map((address) => address.trim()),
    Option.filter((address) => address.length > 0),
  );

const trustCloudflareAddress = Config.boolean("TRUST_CF_CONNECTING_IP").pipe(
  Config.withDefault(false),
);

export const clientAddress = Effect.gen(function* () {
  const request = yield* HttpServerRequest.HttpServerRequest;

  const trustCloudflare = yield* Effect.orDie(trustCloudflareAddress);

  return pipe(
    Headers.get(request.headers, "cf-connecting-ip"),
    Option.filter(() => trustCloudflare),
    Option.orElse(() =>
      pipe(
        Headers.get(request.headers, "x-forwarded-for"),
        Option.flatMap(nearestForwardedAddress),
      ),
    ),
    Option.orElse(() => request.remoteAddress),
    Option.getOrElse(() => UNKNOWN_CLIENT),
  );
});

export interface ConsumeCallRateLimitOptions {
  readonly rule: CallRateLimitRule;
  readonly subject: string;
}

export const consumeCallRateLimit = Effect.fn("calls.consumeRateLimit")(function* ({
  rule,
  subject,
}: ConsumeCallRateLimitOptions) {
  const limiter = yield* RateLimiter.RateLimiter;

  const { limit, window } = CALL_RATE_LIMITS[rule];

  yield* limiter
    .consume({
      key: `calls:${rule}:${subject}`,
      limit,
      window,
      onExceeded: "fail",
      algorithm: "token-bucket",
    })
    .pipe(
      Effect.catchTag("RateLimiterError", (error) =>
        Match.value(error.reason).pipe(
          Match.when("Exceeded", () =>
            Effect.fail(new RateLimitError({ message: "Too many requests. Try again shortly." })),
          ),
          Match.orElse(() =>
            Effect.logWarning("The call rate limiter is unavailable", { rule }).pipe(Effect.asVoid),
          ),
        ),
      ),
    );
});
