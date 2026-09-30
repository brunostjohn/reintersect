import { HttpApiClient, HttpClient } from "@effect/platform";
import { Api } from "@reintersect/backend/client";
import { Duration, Effect } from "effect";
import { sharedBackendUrl } from "./deployment";
import {
  SharedRecapMissingError,
  SharedRecapNotReadyError,
  SharedRecapUnavailableError,
} from "./errors";

const RECAP_READ_TIMEOUT = Duration.seconds(8);

const unavailable = (reason: SharedRecapUnavailableError["reason"]) =>
  Effect.fail(new SharedRecapUnavailableError({ reason }));

const callRecapClient = Effect.gen(function* () {
  const httpClient = yield* HttpClient.HttpClient;
  const baseUrl = yield* Effect.orDie(sharedBackendUrl);

  return yield* HttpApiClient.group(Api, { group: "CallRecap", baseUrl, httpClient });
});

export const readSharedRecap = Effect.fn("shared.recap.read")(
  function* (token: string) {
    const client = yield* callRecapClient;

    return yield* client.getCallRecap({ path: { token } }).pipe(
      Effect.timeoutFail({
        duration: RECAP_READ_TIMEOUT,
        onTimeout: () => new SharedRecapUnavailableError({ reason: "timeout" }),
      }),
    );
  },
  Effect.catchTags({
    CallRecapUnavailableError: ({ reason }) =>
      Effect.fail(
        reason === "notReady" ? new SharedRecapNotReadyError() : new SharedRecapMissingError(),
      ),
    RateLimitError: () => unavailable("rateLimited"),
    DbError: () => unavailable("upstream"),
    ServiceUnavailable: () => unavailable("upstream"),
    ResponseError: () => unavailable("upstream"),
    RequestError: () => unavailable("unreachable"),
    HttpApiDecodeError: (error) => Effect.die(error),
    ParseError: (error) => Effect.die(error),
  }),
);
