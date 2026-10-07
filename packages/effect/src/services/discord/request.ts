import {
  DiscordAPIError,
  HTTPError,
  type RateLimitData,
  RateLimitError,
  type RequestData,
} from "@discordjs/rest";
import {
  Chunk,
  Duration,
  Effect,
  Encoding,
  Match,
  Option,
  Predicate,
  Redacted,
  Schedule,
  Schema,
  Stream,
} from "effect";
import { type DiscordOperation, DiscordRequestError } from "#errors/discord";

const DISCORD_RATE_LIMIT_MAX_WAIT = Duration.minutes(1);

const FORBIDDEN_CODES: ReadonlyArray<number> = [50_001, 50_013];

const NOT_FOUND_CODES: ReadonlyArray<number> = [10_003, 10_004, 10_008];

export const rejectLongRateLimit = ({ retryAfter, timeToReset }: RateLimitData) =>
  Math.max(retryAfter, timeToReset) > Duration.toMillis(DISCORD_RATE_LIMIT_MAX_WAIT);

const isAnyOf = (codes: ReadonlyArray<number>) => (code: number | null) =>
  code !== null && codes.includes(code);

const reasonFor = (status: number, code: number | null) =>
  Match.value({ status, code }).pipe(
    Match.when({ code: isAnyOf(FORBIDDEN_CODES) }, () => "forbidden" as const),
    Match.when({ code: isAnyOf(NOT_FOUND_CODES) }, () => "notFound" as const),
    Match.when({ status: 401 }, () => "unauthorized" as const),
    Match.when({ status: 403 }, () => "forbidden" as const),
    Match.when({ status: 404 }, () => "notFound" as const),
    Match.when({ status: 429 }, () => "rateLimited" as const),
    Match.when(
      { status: (value: number) => value >= 400 && value < 500 },
      () => "invalidRequest" as const,
    ),
    Match.orElse(() => "unavailable" as const),
  );

const toRequestError = (operation: DiscordOperation) => (error: unknown) =>
  Match.value(error).pipe(
    Match.when(
      Match.instanceOf(RateLimitError),
      ({ retryAfter, timeToReset }) =>
        new DiscordRequestError({
          operation,
          reason: "rateLimited",
          status: 429,
          code: null,
          retryAfterMs: Math.max(retryAfter, timeToReset),
        }),
    ),
    Match.when(Match.instanceOf(DiscordAPIError), ({ status, code }) => {
      const numericCode = Option.liftPredicate(code, Predicate.isNumber).pipe(Option.getOrNull);

      return new DiscordRequestError({
        operation,
        reason: reasonFor(status, numericCode),
        status,
        code: numericCode,
      });
    }),
    Match.when(
      Match.instanceOf(HTTPError),
      ({ status }) =>
        new DiscordRequestError({
          operation,
          reason: reasonFor(status, null),
          status,
          code: null,
        }),
    ),
    Match.orElse(
      () => new DiscordRequestError({ operation, reason: "unavailable", status: null, code: null }),
    ),
  );

const READ_RETRY_SCHEDULE = Schedule.exponential("500 millis").pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(2)),
  Schedule.whileInput((error: DiscordRequestError) => error.reason === "unavailable"),
);

interface DiscordRunOptions {
  readonly operation: DiscordOperation;
  readonly run: (signal: AbortSignal) => Promise<unknown>;
}

interface DiscordCallOptions<A, I> extends DiscordRunOptions {
  readonly schema: Schema.Schema<A, I>;
}

const decodeBody = <A, I>({ operation, schema }: DiscordCallOptions<A, I>, body: unknown) =>
  Schema.decodeUnknown(schema)(body).pipe(
    Effect.catchTag("ParseError", () =>
      Effect.fail(
        new DiscordRequestError({ operation, reason: "unavailable", status: null, code: null }),
      ),
    ),
  );

export const execute = ({ operation, run }: DiscordRunOptions) =>
  Effect.tryPromise({ try: run, catch: toRequestError(operation) });

export const send = <A, I>(options: DiscordCallOptions<A, I>) =>
  execute(options).pipe(Effect.flatMap((body) => decodeBody(options, body)));

export const read = <A, I>(options: DiscordCallOptions<A, I>) =>
  execute(options).pipe(
    Effect.retry(READ_RETRY_SCHEDULE),
    Effect.flatMap((body) => decodeBody(options, body)),
  );

export const botRequest = (token: Redacted.Redacted<string>, signal: AbortSignal) =>
  ({
    auth: false,
    headers: { Authorization: `Bot ${Redacted.value(token)}` },
    signal,
  }) satisfies RequestData;

interface DiscordFormRequestOptions {
  readonly clientId: string;
  readonly clientSecret: Redacted.Redacted<string>;
  readonly form: Record<string, string>;
  readonly signal: AbortSignal;
}

export const formRequest = ({ clientId, clientSecret, form, signal }: DiscordFormRequestOptions) =>
  ({
    auth: false,
    passThroughBody: true,
    body: new URLSearchParams(form),
    headers: {
      Authorization: `Basic ${Encoding.encodeBase64(`${clientId}:${Redacted.value(clientSecret)}`)}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    signal,
  }) satisfies RequestData;

export const paginate = <A, S, E>(
  initial: Option.Option<S>,
  page: (
    cursor: Option.Option<S>,
  ) => Effect.Effect<readonly [ReadonlyArray<A>, Option.Option<S>], E>,
) =>
  Stream.paginateChunkEffect(initial, (cursor) =>
    page(cursor).pipe(
      Effect.map(
        ([items, next]) => [Chunk.fromIterable(items), Option.map(next, Option.some)] as const,
      ),
    ),
  );
