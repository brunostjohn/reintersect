import { Headers, HttpServerRequest } from "@effect/platform";
import { authenticateGuest } from "@reintersect/effect/calls";
import { CallGuestUnauthorizedError } from "@reintersect/effect/errors";
import { assertCircleWritableViaPrisma } from "@reintersect/zero/server";
import { Effect, Option, pipe } from "effect";
import { type CallRateLimitRule, consumeCallRateLimit } from "./rateLimits";

const BEARER_PATTERN = /^Bearer\s+(\S+)$/i;

const presentedCredential = (header: string) =>
  pipe(
    Option.fromNullable(BEARER_PATTERN.exec(header.trim())),
    Option.flatMapNullable(([, credential]) => credential),
  );

export const authenticateGuestRequest = Effect.fn("calls.authenticateGuestRequest")(function* (
  rule: CallRateLimitRule,
) {
  const request = yield* HttpServerRequest.HttpServerRequest;

  const credential = pipe(
    Headers.get(request.headers, "authorization"),
    Option.flatMap(presentedCredential),
    Option.getOrElse(() => ""),
  );
  const guest = yield* authenticateGuest(credential);

  yield* consumeCallRateLimit({ rule, subject: guest.participant.id });
  yield* Option.match(Option.fromNullable(guest.call.teamId), {
    onNone: () => Effect.fail(new CallGuestUnauthorizedError({ reason: "unknown" })),
    onSome: (teamId) =>
      assertCircleWritableViaPrisma(teamId).pipe(
        Effect.catchTag(
          "ConnectCircleReadOnlyError",
          () => new CallGuestUnauthorizedError({ reason: "ended" }),
        ),
      ),
  });

  return guest;
});
