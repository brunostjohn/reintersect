import type { HttpClientError, UrlParams } from "@effect/platform";
import type { ViewerEndpoint, ViewerLink } from "./types";
import { FetchHttpClient, HttpClient } from "@effect/platform";
import { Array, Duration, Effect, Either, identity, Option, Schema } from "effect";
import { resolveBackendUrl } from "./backendUrl";
import { ViewerRequestError, ViewerTimeoutError } from "./viewerFailure";

const HTTP_OK = 200;

const VIEWER_REQUEST_TIMEOUT = Duration.seconds(8);

const ErrorBodySchema = Schema.Struct({ _tag: Schema.String });

type ViewerRequestFailure = ViewerRequestError | HttpClientError.HttpClientError;

interface ViewerUrlOptions extends ViewerLink {
  readonly backendUrl: string;
  readonly path: ReadonlyArray<string>;
}

export const viewerUrl = ({ backendUrl, connectionId, key, path }: ViewerUrlOptions) =>
  resolveBackendUrl(
    backendUrl,
    Array.join(
      ["/connect/view", ...Array.map([connectionId, key, ...path], encodeURIComponent)],
      "/",
    ),
  );

interface ViewerGetOptions<A, I> {
  readonly url: string;
  readonly urlParams?: UrlParams.Input;
  readonly schema: Schema.Schema<A, I>;
}

export const viewerGet = <A, I>({ url, urlParams = {}, schema }: ViewerGetOptions<A, I>) =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;

    const response = yield* HttpClient.withTracerDisabledWhen(client, () => true).get(url, {
      urlParams,
    });

    if (response.status !== HTTP_OK) {
      const body = yield* response.json.pipe(
        Effect.catchTag("ResponseError", () => Effect.succeed(null)),
      );
      const reason = Option.getOrNull(
        Option.map(Schema.decodeUnknownOption(ErrorBodySchema)(body), ({ _tag }) => _tag),
      );

      return yield* new ViewerRequestError({ status: response.status, reason });
    }

    const decoded = yield* Effect.flatMap(response.json, Schema.decodeUnknown(schema)).pipe(
      Effect.catchTag("ParseError", Effect.die),
    );

    return yield* Schema.encode(schema)(decoded).pipe(Effect.catchTag("ParseError", Effect.die));
  }).pipe(Effect.withSpan("connect.viewer.get"));

interface RunViewerRequestOptions {
  readonly fetch: ViewerEndpoint["fetch"];
  readonly signal: AbortSignal;
}

export const runViewerRequest = <A>(
  program: Effect.Effect<A, ViewerRequestFailure, HttpClient.HttpClient>,
  { fetch, signal }: RunViewerRequestOptions,
) =>
  program
    .pipe(
      Effect.timeoutFail({
        duration: VIEWER_REQUEST_TIMEOUT,
        onTimeout: () =>
          new ViewerTimeoutError({ timeoutMs: Duration.toMillis(VIEWER_REQUEST_TIMEOUT) }),
      }),
      Effect.either,
      Effect.provide(FetchHttpClient.layer),
      Effect.provideService(FetchHttpClient.Fetch, fetch),
      (either) => Effect.runPromise(either, { signal }),
    )
    .then(Either.getOrThrowWith(identity));
