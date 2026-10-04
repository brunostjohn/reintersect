import type { HttpClientResponse } from "@effect/platform";
import type { SlackDeliveryFailure } from "./types";
import { WebAPIHTTPError, WebAPIPlatformError, WebAPIRateLimitedError } from "@slack/web-api";
import {
  Array,
  Chunk,
  Duration,
  Effect,
  Match,
  Option,
  ParseResult,
  Schedule,
  Schema,
  Stream,
} from "effect";
import {
  SlackApiError,
  SlackDecodeCause,
  SlackHttpStatusCause,
  type SlackOperation,
  SlackPlatformCause,
  SlackRateLimitedError,
  SlackRequestCause,
  SlackTokenInvalidCode,
  SlackTokenInvalidError,
} from "#errors/slack";

const SLACK_DEFAULT_RETRY_AFTER = Duration.seconds(60);

const SLACK_READ_RATE_LIMIT_MAX_WAIT = Duration.seconds(60);

type SlackCallError = SlackApiError | SlackTokenInvalidError | SlackRateLimitedError;

const PEER_TERMINAL_CODES: ReadonlyArray<string> = [
  "invalid_auth",
  "token_revoked",
  "account_inactive",
  "channel_not_found",
  "is_archived",
  "not_in_channel",
  "missing_scope",
];

const TRANSIENT_PLATFORM_CODES: ReadonlyArray<string> = [
  "internal_error",
  "fatal_error",
  "service_unavailable",
  "request_timeout",
  "team_added_to_org",
];

const classifyPlatformCode = (code: string) =>
  Match.value(code).pipe(
    Match.withReturnType<SlackDeliveryFailure>(),
    Match.when("ratelimited", () => ({
      kind: "rateLimited",
      retryAfterMs: Duration.toMillis(SLACK_DEFAULT_RETRY_AFTER),
    })),
    Match.when(
      (value) => Array.contains(PEER_TERMINAL_CODES, value),
      () => ({ kind: "peerTerminal", code }),
    ),
    Match.when(
      (value) => Array.contains(TRANSIENT_PLATFORM_CODES, value),
      () => ({ kind: "retryable", code }),
    ),
    Match.orElse(() => ({ kind: "rowTerminal", code })),
  );

const classifyHttpStatus = (status: number) =>
  Match.value(status).pipe(
    Match.withReturnType<SlackDeliveryFailure>(),
    Match.when(
      (value) => value >= 500 || value === 408,
      () => ({ kind: "retryable", code: `http_${status}` }),
    ),
    Match.orElse(() => ({ kind: "rowTerminal", code: `http_${status}` })),
  );

export const classifyDeliveryFailure = (error: SlackCallError) =>
  Match.value(error).pipe(
    Match.withReturnType<SlackDeliveryFailure>(),
    Match.tag("SlackRateLimitedError", ({ retryAfterMs }) => ({
      kind: "rateLimited",
      retryAfterMs,
    })),
    Match.tag("SlackTokenInvalidError", ({ code }) => ({ kind: "peerTerminal", code })),
    Match.tag("SlackApiError", ({ cause }) =>
      Match.value(cause).pipe(
        Match.withReturnType<SlackDeliveryFailure>(),
        Match.tag("SlackPlatformCause", ({ code }) => classifyPlatformCode(code)),
        Match.tag("SlackHttpStatusCause", ({ status }) => classifyHttpStatus(status)),
        Match.tag("SlackRequestCause", () => ({ kind: "retryable", code: "request_failed" })),
        Match.tag("SlackDecodeCause", () => ({ kind: "retryable", code: "decode_failed" })),
        Match.exhaustive,
      ),
    ),
    Match.exhaustive,
  );

const isRetryable = (error: SlackCallError) =>
  Match.value(error).pipe(
    Match.tag(
      "SlackRateLimitedError",
      ({ retryAfterMs }) => retryAfterMs <= Duration.toMillis(SLACK_READ_RATE_LIMIT_MAX_WAIT),
    ),
    Match.tag("SlackApiError", ({ cause }) =>
      Match.value(cause).pipe(
        Match.tag("SlackHttpStatusCause", ({ status }) => status >= 500),
        Match.tag("SlackRequestCause", () => true),
        Match.orElse(() => false),
      ),
    ),
    Match.orElse(() => false),
  );

export const READ_RETRY_SCHEDULE = Schedule.exponential("1 second").pipe(
  Schedule.jittered,
  Schedule.union(Schedule.spaced("30 seconds")),
  Schedule.intersect(Schedule.recurs(4)),
  Schedule.intersect(Schedule.identity<SlackCallError>()),
  Schedule.modifyDelay(([, error], delay) =>
    error._tag === "SlackRateLimitedError"
      ? Duration.max(delay, Duration.millis(error.retryAfterMs))
      : delay,
  ),
  Schedule.whileInput(isRetryable),
);

export const parseHeaderNumber = (value: string | undefined) =>
  Option.fromNullable(value).pipe(
    Option.flatMap(Schema.decodeUnknownOption(Schema.NumberFromString)),
    Option.filter((parsed) => parsed >= 0),
  );

export const retryAfterFromHeader = (header: string | undefined) =>
  parseHeaderNumber(header).pipe(
    Option.map((seconds) => seconds * 1000),
    Option.getOrElse(() => Duration.toMillis(SLACK_DEFAULT_RETRY_AFTER)),
  );

export const parseUrl = Option.liftThrowable((raw: string) => new URL(raw));

export const failOnStatus = (
  operation: SlackOperation,
  { status, headers }: HttpClientResponse.HttpClientResponse,
) =>
  Match.value(status).pipe(
    Match.when(403, () =>
      Effect.fail(
        new SlackApiError({ operation, cause: new SlackPlatformCause({ code: "forbidden" }) }),
      ),
    ),
    Match.when(
      (code) => code === 404 || code === 410,
      () =>
        Effect.fail(
          new SlackApiError({
            operation,
            cause: new SlackPlatformCause({ code: "file_not_found" }),
          }),
        ),
    ),
    Match.when(429, () =>
      Effect.fail(
        new SlackRateLimitedError({
          operation,
          retryAfterMs: retryAfterFromHeader(headers["retry-after"]),
        }),
      ),
    ),
    Match.when(
      (code) => code < 200 || code >= 300,
      (code) =>
        Effect.fail(
          new SlackApiError({ operation, cause: new SlackHttpStatusCause({ status: code }) }),
        ),
    ),
    Match.orElse(() => Effect.void),
  );

const fromSdkError = (operation: SlackOperation) => (error: unknown) =>
  Match.value(error).pipe(
    Match.when(
      Match.instanceOf(WebAPIRateLimitedError),
      (limited) =>
        new SlackRateLimitedError({ operation, retryAfterMs: limited.retryAfter * 1000 }),
    ),
    Match.when(Match.instanceOf(WebAPIPlatformError), (platform) =>
      Option.match(Schema.decodeUnknownOption(SlackTokenInvalidCode)(platform.data.error), {
        onSome: (code) => new SlackTokenInvalidError({ operation, code }),
        onNone: () =>
          new SlackApiError({
            operation,
            cause: new SlackPlatformCause({ code: platform.data.error }),
          }),
      }),
    ),
    Match.when(
      Match.instanceOf(WebAPIHTTPError),
      (http) =>
        new SlackApiError({
          operation,
          cause: new SlackHttpStatusCause({ status: http.statusCode }),
        }),
    ),
    Match.orElse(
      (other) =>
        new SlackApiError({
          operation,
          cause: new SlackRequestCause({
            message: other instanceof Error ? other.message : "The Slack request failed.",
          }),
        }),
    ),
  );

interface SlackCallOptions<A, I> {
  readonly operation: SlackOperation;
  readonly schema: Schema.Schema<A, I>;
  readonly run: () => Promise<unknown>;
}

export const call = <A, I>({ operation, schema, run }: SlackCallOptions<A, I>) =>
  Effect.tryPromise({ try: run, catch: fromSdkError(operation) }).pipe(
    Effect.flatMap(Schema.decodeUnknown(schema, { onExcessProperty: "ignore" })),
    Effect.catchTag("ParseError", (error) =>
      Effect.fail(
        new SlackApiError({
          operation,
          cause: new SlackDecodeCause({
            message: `Unexpected Slack response at ${ParseResult.ArrayFormatter.formatErrorSync(
              error,
            )
              .map(({ path }) => path.join(".") || "(root)")
              .join(", ")}`,
          }),
        }),
      ),
    ),
    Effect.withSpan(`slack.${operation}`),
  );

export const read = <A, I>(options: SlackCallOptions<A, I>) =>
  call(options).pipe(Effect.retry(READ_RETRY_SCHEDULE));

export const pages = <A>(
  page: (
    cursor: string | undefined,
  ) => Effect.Effect<readonly [ReadonlyArray<A>, Option.Option<string>], SlackCallError>,
) =>
  Stream.paginateChunkEffect(Option.none<string>(), (cursor) =>
    page(Option.getOrUndefined(cursor)).pipe(
      Effect.map(
        ([items, next]) => [Chunk.fromIterable(items), Option.map(next, Option.some)] as const,
      ),
    ),
  );
