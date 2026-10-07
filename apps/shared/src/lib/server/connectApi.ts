import { HttpApiClient, HttpClient } from "@effect/platform";
import { Api } from "@reintersect/backend/client";
import { Duration, Effect, Schema } from "effect";
import { sharedBackendUrl } from "./deployment";

const CONNECT_READ_TIMEOUT = Duration.seconds(5);

export class SharedConnectLinkInvalidError extends Schema.TaggedError<SharedConnectLinkInvalidError>()(
  "SharedConnectLinkInvalidError",
  {},
) {}

export class SharedConnectInviteInvalidError extends Schema.TaggedError<SharedConnectInviteInvalidError>()(
  "SharedConnectInviteInvalidError",
  { reason: Schema.Literal("expired", "consumed", "unknown") },
) {}

export class SharedConnectUnavailableError extends Schema.TaggedError<SharedConnectUnavailableError>()(
  "SharedConnectUnavailableError",
  { reason: Schema.Literal("rateLimited", "upstream", "unreachable", "timeout") },
) {}

const unavailable = (reason: SharedConnectUnavailableError["reason"]) =>
  Effect.fail(new SharedConnectUnavailableError({ reason }));

const timedOut = () => new SharedConnectUnavailableError({ reason: "timeout" });

export const withReadTimeout = Effect.timeoutFail({
  duration: CONNECT_READ_TIMEOUT,
  onTimeout: timedOut,
});

export const transportFailures = {
  DbError: () => unavailable("upstream"),
  ResponseError: () => unavailable("upstream"),
  RequestError: () => unavailable("unreachable"),
  HttpApiDecodeError: (error: unknown) => Effect.die(error),
  ParseError: (error: unknown) => Effect.die(error),
};

export const viewFailures = {
  ...transportFailures,
  ConnectLinkInvalidError: () => Effect.fail(new SharedConnectLinkInvalidError()),
  RateLimitError: () => unavailable("rateLimited"),
  ServiceUnavailable: () => unavailable("upstream"),
};

const connectInviteClient = Effect.gen(function* () {
  const httpClient = yield* HttpClient.HttpClient;
  const baseUrl = yield* Effect.orDie(sharedBackendUrl);

  return yield* HttpApiClient.group(Api, { group: "ConnectInvite", baseUrl, httpClient });
});

export const readConnectInvite = Effect.fn("shared.connect.invite")(
  function* (token: string) {
    const client = yield* connectInviteClient;

    return yield* client.getConnectInvite({ path: { token } }).pipe(withReadTimeout);
  },
  Effect.catchTags({
    ...transportFailures,
    ConnectInviteInvalidError: ({ reason }) =>
      Effect.fail(new SharedConnectInviteInvalidError({ reason })),
  }),
);
