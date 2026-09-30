import type { RsvpChoice } from "$lib/rsvp";
import { HttpApiClient, HttpClient } from "@effect/platform";
import { Api } from "@reintersect/backend/client";
import { Duration, Effect } from "effect";
import { sharedBackendUrl } from "./deployment";
import {
  SharedRsvpClosedError,
  SharedRsvpMissingError,
  SharedRsvpUnavailableError,
} from "./errors";

const RSVP_READ_TIMEOUT = Duration.seconds(8);

const RSVP_RECORD_TIMEOUT = Duration.seconds(10);

const unavailable = (reason: SharedRsvpUnavailableError["reason"]) =>
  Effect.fail(new SharedRsvpUnavailableError({ reason }));

const timedOut = () => new SharedRsvpUnavailableError({ reason: "timeout" });

const rsvpClient = Effect.gen(function* () {
  const httpClient = yield* HttpClient.HttpClient;
  const baseUrl = yield* Effect.orDie(sharedBackendUrl);

  return yield* HttpApiClient.group(Api, { group: "CallRsvp", baseUrl, httpClient });
});

export const readSharedRsvp = Effect.fn("shared.rsvp.read")(
  function* (token: string) {
    const client = yield* rsvpClient;

    return yield* client
      .getCallRsvp({ path: { token } })
      .pipe(Effect.timeoutFail({ duration: RSVP_READ_TIMEOUT, onTimeout: timedOut }));
  },
  Effect.catchTags({
    CallLinkInvalidError: () => Effect.fail(new SharedRsvpMissingError()),
    RateLimitError: () => unavailable("rateLimited"),
    DbError: () => unavailable("upstream"),
    ServiceUnavailable: () => unavailable("upstream"),
    ResponseError: () => unavailable("upstream"),
    RequestError: () => unavailable("unreachable"),
    HttpApiDecodeError: (error) => Effect.die(error),
    ParseError: (error) => Effect.die(error),
  }),
);

interface RecordSharedRsvpOptions {
  readonly token: string;
  readonly choice: RsvpChoice;
}

export const recordSharedRsvp = Effect.fn("shared.rsvp.record")(
  function* ({ token, choice }: RecordSharedRsvpOptions) {
    const client = yield* rsvpClient;

    return yield* client
      .recordCallRsvp({ payload: { inviteToken: token, response: choice } })
      .pipe(Effect.timeoutFail({ duration: RSVP_RECORD_TIMEOUT, onTimeout: timedOut }));
  },
  Effect.catchTags({
    CallLinkInvalidError: () => Effect.fail(new SharedRsvpMissingError()),
    CallRsvpClosedError: ({ reason }) => Effect.fail(new SharedRsvpClosedError({ reason })),
    RateLimitError: () => unavailable("rateLimited"),
    DbError: () => unavailable("upstream"),
    ServiceUnavailable: () => unavailable("upstream"),
    ResponseError: () => unavailable("upstream"),
    RequestError: () => unavailable("unreachable"),
    HttpApiDecodeError: (error) => Effect.die(error),
    ParseError: (error) => Effect.die(error),
  }),
);
