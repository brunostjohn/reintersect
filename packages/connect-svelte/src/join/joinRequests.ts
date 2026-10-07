import type { HttpClientResponse } from "@effect/platform";
import type { ConnectChatProvider } from "@reintersect/effect/schema/connect";
import type { CreateQueryOptions } from "@tanstack/svelte-query";
import type {
  JoinChatInstallOptions,
  JoinEndpoint,
  JoinInviteQueryOptions,
  JoinInviteState as JoinInviteStateType,
  JoinUnavailableReason,
} from "./types";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "@effect/platform";
import { ConnectInviteInfoSchema } from "@reintersect/effect/schema/connect";
import { Array, Data, Duration, Effect, Either, identity, Option, Schema } from "effect";
import { resolveInviterAvatar } from "./inviterAvatar";

export const JoinInviteState = Data.taggedEnum<JoinInviteStateType>();

export type JoinInviteState = JoinInviteStateType;

const INVITE_STALE = Duration.minutes(1);

const JOIN_REQUEST_TIMEOUT = Duration.seconds(8);

const HTTP_OK = 200;

const HTTP_NOT_FOUND = 404;

const HTTP_TOO_MANY_REQUESTS = 429;

const JoinFailureSchema = Schema.Union(
  Schema.TaggedStruct("ConnectInviteInvalidError", {
    reason: Schema.Literal("expired", "consumed", "unknown"),
  }),
  Schema.Struct({ _tag: Schema.String }),
);

export class JoinRequestError extends Schema.TaggedError<JoinRequestError>()("JoinRequestError", {
  status: Schema.Number,
  failure: Schema.NullOr(JoinFailureSchema),
}) {}

export const joinRequestFailure = (error: unknown) =>
  error instanceof JoinRequestError ? Option.fromNullable(error.failure) : Option.none();

const InstallStartSchema = Schema.Struct({ authorizeUrl: Schema.String });

interface JoinApiUrlOptions {
  readonly backendUrl: string;
  readonly path: ReadonlyArray<string>;
}

const joinApiUrl = ({ backendUrl, path }: JoinApiUrlOptions) =>
  Array.join([backendUrl.replace(/\/+$/u, ""), ...Array.map(path, encodeURIComponent)], "/");

const unavailable = (reason: JoinUnavailableReason) => JoinInviteState.Unavailable({ reason });

const inviteState = (response: HttpClientResponse.HttpClientResponse, backendUrl: string) => {
  if (response.status === HTTP_OK) {
    return Effect.map(
      Effect.flatMap(response.json, Schema.decodeUnknown(ConnectInviteInfoSchema)),
      (info) => {
        if (info._tag === "open")
          return JoinInviteState.Open({ invite: resolveInviterAvatar(info, backendUrl) });

        const { _tag: _closed, reason, ...parties } = info;

        return JoinInviteState.Closed({
          reason,
          parties: resolveInviterAvatar(parties, backendUrl),
        });
      },
    );
  }

  if (response.status === HTTP_NOT_FOUND) return Effect.succeed(JoinInviteState.Unknown());
  if (response.status === HTTP_TOO_MANY_REQUESTS) return Effect.succeed(unavailable("rateLimited"));

  return Effect.succeed(unavailable("upstream"));
};

const readInviteState = ({ backendUrl, path }: JoinApiUrlOptions) =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;

    const response = yield* HttpClient.withTracerDisabledWhen(client, () => true).get(
      joinApiUrl({ backendUrl, path }),
    );

    return yield* inviteState(response, backendUrl);
  }).pipe(
    Effect.timeout(JOIN_REQUEST_TIMEOUT),
    Effect.catchTags({
      RequestError: () => Effect.succeed(unavailable("unreachable")),
      ResponseError: () => Effect.succeed(unavailable("upstream")),
      TimeoutException: () => Effect.succeed(unavailable("timeout")),
      ParseError: Effect.die,
    }),
    Effect.withSpan("connect.join.invite"),
  );

const failureOf = (response: HttpClientResponse.HttpClientResponse) =>
  response.json.pipe(
    Effect.map((body) => Option.getOrNull(Schema.decodeUnknownOption(JoinFailureSchema)(body))),
    Effect.catchTag("ResponseError", () => Effect.succeed(null)),
    Effect.flatMap((failure) =>
      Effect.fail(new JoinRequestError({ status: response.status, failure })),
    ),
  );

interface PostInstallOptions {
  readonly url: string;
  readonly body: Readonly<Record<string, string>>;
}

const postInstall = Effect.fn("connect.join.beginInstall")(function* ({
  url,
  body,
}: PostInstallOptions) {
  const client = yield* HttpClient.HttpClient;

  const response = yield* HttpClientRequest.post(url).pipe(
    HttpClientRequest.bodyUnsafeJson(body),
    HttpClient.withTracerDisabledWhen(client, () => true).execute,
  );

  if (response.status !== HTTP_OK) return yield* failureOf(response);

  return yield* Effect.flatMap(response.json, Schema.decodeUnknown(InstallStartSchema)).pipe(
    Effect.catchTag("ParseError", Effect.die),
  );
});

interface RunJoinRequestOptions {
  readonly fetch: JoinEndpoint["fetch"];
  readonly signal?: AbortSignal;
}

const runJoinRequest = <A, E>(
  program: Effect.Effect<A, E, HttpClient.HttpClient>,
  { fetch, signal }: RunJoinRequestOptions,
) =>
  program
    .pipe(
      Effect.either,
      Effect.provide(FetchHttpClient.layer),
      Effect.provideService(FetchHttpClient.Fetch, fetch),
      (either) => Effect.runPromise(either, { signal }),
    )
    .then(Either.getOrThrowWith(identity));

export const joinInviteQuery = ({ backendUrl, fetch, token }: JoinInviteQueryOptions) =>
  ({
    queryKey: ["connect-join", token, "invite"],
    staleTime: Duration.toMillis(INVITE_STALE),
    retry: false,
    queryFn: ({ signal }) =>
      runJoinRequest(readInviteState({ backendUrl, path: ["connect", "invite", token] }), {
        fetch,
        signal,
      }),
  }) satisfies CreateQueryOptions<JoinInviteState>;

const INSTALL_BEGIN_BODY: Record<
  ConnectChatProvider,
  (token: string) => Readonly<Record<string, string>>
> = {
  slack: (token) => ({ token }),
  discord: (inviteToken) => ({ inviteToken }),
};

export const beginJoinChatInstall = ({
  provider,
  backendUrl,
  fetch,
  token,
}: JoinChatInstallOptions) =>
  runJoinRequest(
    postInstall({
      url: joinApiUrl({ backendUrl, path: ["connect", provider, "install", "begin"] }),
      body: INSTALL_BEGIN_BODY[provider](token),
    }).pipe(Effect.timeout(JOIN_REQUEST_TIMEOUT)),
    { fetch },
  );
