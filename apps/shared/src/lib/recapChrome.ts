import type { HttpClientResponse } from "@effect/platform";
import type { QueryFunctionContext } from "@tanstack/svelte-query";
import type { SharedRecapState as RecapState, SharedRecapUnavailableReason } from "$lib/types";
import { FetchHttpClient, HttpClient } from "@effect/platform";
import { PublicRecapResponseSchema } from "@reintersect/effect/types/publicRecap";
import { Data, Duration, Effect, Option, Schema } from "effect";
import { recapChromeQueryKey } from "./recapKeys";

export const SharedRecapState = Data.taggedEnum<RecapState>();

const RECAP_READ_TIMEOUT = Duration.seconds(8);

const HTTP_OK = 200;

const HTTP_NOT_FOUND = 404;

const HTTP_TOO_MANY_REQUESTS = 429;

const HTTP_SERVICE_UNAVAILABLE = 503;

const decodeChrome = Schema.decodeUnknown(PublicRecapResponseSchema);

const decodeUnavailable = Schema.decodeUnknownOption(
  Schema.Struct({
    _tag: Schema.Literal("CallRecapUnavailableError"),
    reason: Schema.Literal("unknown", "expired", "notReady"),
  }),
);

const unavailable = (reason: SharedRecapUnavailableReason) =>
  SharedRecapState.Unavailable({ reason });

const missingOrNotReady = (body: unknown) =>
  Option.exists(decodeUnavailable(body), ({ reason }) => reason === "notReady")
    ? SharedRecapState.NotReady()
    : SharedRecapState.Missing();

const stateOf = (response: HttpClientResponse.HttpClientResponse) => {
  if (response.status === HTTP_OK) {
    return Effect.map(Effect.flatMap(response.json, decodeChrome), (recap) =>
      SharedRecapState.Ready({ recap }),
    );
  }

  if (response.status === HTTP_NOT_FOUND) return Effect.map(response.json, missingOrNotReady);
  if (response.status === HTTP_TOO_MANY_REQUESTS) return Effect.succeed(unavailable("rateLimited"));

  return Effect.succeed(unavailable("upstream"));
};

const readRecapState = Effect.fn("shared.recap.chrome")(
  function* (url: string) {
    const client = yield* HttpClient.HttpClient;

    const response = yield* HttpClient.withTracerPropagation(client, false).get(url);

    return yield* stateOf(response);
  },
  Effect.timeout(RECAP_READ_TIMEOUT),
  Effect.catchTags({
    RequestError: () => Effect.succeed(unavailable("unreachable")),
    ResponseError: () => Effect.succeed(unavailable("upstream")),
    TimeoutException: () => Effect.succeed(unavailable("timeout")),
    ParseError: (error) => Effect.die(error),
  }),
);

export interface RecapChromeQueryOptions {
  readonly backendUrl: string;
  readonly token: string;
  readonly fetch: typeof globalThis.fetch;
}

export const recapChromeQueryOptions = ({ backendUrl, token, fetch }: RecapChromeQueryOptions) => ({
  queryKey: recapChromeQueryKey(token),
  queryFn: ({ signal }: QueryFunctionContext) =>
    Effect.runPromise(
      readRecapState(
        `${backendUrl.replace(/\/+$/u, "")}/call-recap/${encodeURIComponent(token)}`,
      ).pipe(
        Effect.provide(FetchHttpClient.layer),
        Effect.provideService(FetchHttpClient.Fetch, fetch),
      ),
      { signal },
    ),
  staleTime: Number.POSITIVE_INFINITY,
  retry: false,
});

export const recapStateStatus = SharedRecapState.$match({
  Ready: () => HTTP_OK,
  Missing: () => HTTP_NOT_FOUND,
  NotReady: () => HTTP_SERVICE_UNAVAILABLE,
  Unavailable: () => HTTP_SERVICE_UNAVAILABLE,
});

export const recapErrorKind = SharedRecapState.$match({
  Ready: () => null,
  Missing: () => "missing" as const,
  NotReady: () => "notReady" as const,
  Unavailable: () => "failed" as const,
});
