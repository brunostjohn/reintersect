import type { AppClientContext } from "./types";
import { HttpApiClient, HttpClient, HttpClientRequest } from "@effect/platform";
import { ReintersectAppApi } from "@reintersect/api/apps";
import { Array, Effect, Option, ParseResult, Predicate, pipe, Ref } from "effect";
import {
  ReintersectSdkInvalidInputError,
  ReintersectSdkInvalidResponseError,
  reintersectSdkErrorFields,
} from "#errors";
import {
  DEFAULT_REQUEST_TIMEOUT_MILLISECONDS,
  makeReintersectApiUnknownError,
  mapReintersectTransport,
  withReintersectTimeout,
} from "#transport";

const PRODUCT_HEADER = "x-reintersect-product";

const UNAUTHORIZED = 401;

type AppGroup =
  | "blocks"
  | "references"
  | "notifications"
  | "replies"
  | "invocations"
  | "streams"
  | "searchObjects"
  | "memories";

interface GroupClientOptions {
  readonly baseUrl: string;
  readonly httpClient: HttpClient.HttpClient;
}

const groupClient = <const G extends AppGroup>(group: G, options: GroupClientOptions) =>
  HttpApiClient.group(ReintersectAppApi, { group, ...options });

export type AppGroupClient<G extends AppGroup> = Effect.Effect.Success<
  ReturnType<typeof groupClient<G>>
>;

export interface AppRequestOptions<G extends AppGroup, A, E> {
  readonly group: G;
  readonly operation: string;
  readonly blockId?: string;
  readonly send: (client: AppGroupClient<G>) => Effect.Effect<A, E | ParseResult.ParseError>;
}

const inputPath = (error: ParseResult.ParseError) =>
  pipe(
    Array.head(ParseResult.ArrayFormatter.formatErrorSync(error)),
    Option.map(({ path }) =>
      Array.filter(path, (key): key is string | number => !Predicate.isSymbol(key)),
    ),
    Option.getOrElse((): ReadonlyArray<string | number> => []),
  );

const parseFailure = (status: Option.Option<number>, error: ParseResult.ParseError) =>
  Option.match(status, {
    onNone: () =>
      new ReintersectSdkInvalidInputError({
        ...reintersectSdkErrorFields("The request input is invalid.", inputPath(error)),
      }),
    onSome: (value) =>
      value >= 200 && value < 300
        ? new ReintersectSdkInvalidResponseError({
            ...reintersectSdkErrorFields("Reintersect returned an invalid response body."),
            reason: "invalid-body",
            status: value,
          })
        : makeReintersectApiUnknownError(value),
  });

export const appRequest = Effect.fn("ReintersectAppClient.request")(function* <
  G extends AppGroup,
  A,
  E,
>(context: AppClientContext, options: AppRequestOptions<G, A, E>) {
  const httpClient = yield* context.http;

  const target = { blockId: options.blockId };
  const headers = yield* context.authorize(target);
  const status = yield* Ref.make(Option.none<number>());
  const client = yield* groupClient(options.group, {
    baseUrl: context.baseUrl,
    httpClient: httpClient.pipe(
      HttpClient.mapRequest(HttpClientRequest.setHeaders({ ...headers, [PRODUCT_HEADER]: "sdk" })),
      HttpClient.tap((response) => Ref.set(status, Option.some(response.status))),
    ),
  });

  yield* Effect.annotateCurrentSpan({ "reintersect.operation": options.operation });
  return yield* options.send(client).pipe(
    Effect.tapError(() =>
      Effect.flatMap(Ref.get(status), (received) =>
        Effect.when(context.rejected(target), () => Option.contains(received, UNAUTHORIZED)),
      ),
    ),
    Effect.catchIf(ParseResult.isParseError, (error) =>
      Effect.flatMap(Ref.get(status), (received) => Effect.fail(parseFailure(received, error))),
    ),
    mapReintersectTransport,
    (request) =>
      withReintersectTimeout(request, options.operation, DEFAULT_REQUEST_TIMEOUT_MILLISECONDS),
  );
});
