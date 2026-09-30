import type { SpecificsWithoutDBAKeys } from "#types/modelAuth";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { Array, Duration, Effect, Option, pipe, Schema } from "effect";
import { CODEX_API_ORIGIN } from "#ai/adapters/codex/constants";
import {
  CODEX_CLIENT_VERSION,
  CODEX_USER_AGENT,
  ORIGINATOR,
} from "#services/userModelCredentials/adapters/codex/constants";
import { wrapRequestEffectErrors } from "#services/userModelCredentials/adapters/utils";

const CODEX_USAGE_URL = `${CODEX_API_ORIGIN}/backend-api/wham/usage`;
const SESSION_WINDOW_SECONDS = Duration.toSeconds(Duration.hours(5));
const WEEKLY_WINDOW_SECONDS = Duration.toSeconds(Duration.days(7));

const CodexUsageWindowSchema = Schema.Struct({
  used_percent: Schema.optionalWith(Schema.Number, { nullable: true, as: "Option" }),
  limit_window_seconds: Schema.optionalWith(Schema.Number, { nullable: true, as: "Option" }),
  reset_at: Schema.optionalWith(Schema.Number, { nullable: true, as: "Option" }),
});

const CodexUsageResponseSchema = Schema.Struct({
  plan_type: Schema.optionalWith(Schema.String, { nullable: true, as: "Option" }),
  rate_limit: Schema.optionalWith(
    Schema.Struct({
      primary_window: Schema.optionalWith(CodexUsageWindowSchema, {
        nullable: true,
        as: "Option",
      }),
      secondary_window: Schema.optionalWith(CodexUsageWindowSchema, {
        nullable: true,
        as: "Option",
      }),
    }),
    { nullable: true, as: "Option" },
  ),
  credits: Schema.optionalWith(
    Schema.Struct({
      has_credits: Schema.optionalWith(Schema.Boolean, { nullable: true, as: "Option" }),
    }),
    { nullable: true, as: "Option" },
  ),
});

const windowLasting = (
  windows: ReadonlyArray<typeof CodexUsageWindowSchema.Type>,
  seconds: number,
) =>
  pipe(
    windows,
    Array.findFirst((window) => Option.contains(window.limit_window_seconds, seconds)),
    Option.flatMap((window) =>
      Option.map(window.used_percent, (usedPercent) => ({
        usedPercent,
        resetsAt: Option.map(window.reset_at, (resetAt) => new Date(resetAt * 1000)),
      })),
    ),
  );

export const fetchCodexUsage = Effect.fn("CodexAdapter.fetchUsage")(function* ({
  accessToken,
  accountId,
}: SpecificsWithoutDBAKeys<"OpenAICodex">) {
  const client = HttpClient.filterStatusOk(yield* HttpClient.HttpClient);

  if (accountId === null) return Option.none();

  const request = HttpClientRequest.get(CODEX_USAGE_URL).pipe(
    HttpClientRequest.setHeaders({
      Authorization: `Bearer ${accessToken}`,
      "chatgpt-account-id": accountId,
      originator: ORIGINATOR,
      version: CODEX_CLIENT_VERSION,
      "User-Agent": CODEX_USER_AGENT,
      accept: "application/json",
    }),
  );

  const usage = yield* client
    .execute(request)
    .pipe(
      Effect.andThen(HttpClientResponse.schemaBodyJson(CodexUsageResponseSchema)),
      wrapRequestEffectErrors,
    );

  const windows = pipe(
    usage.rate_limit,
    Option.map((rateLimit) =>
      Array.getSomes([rateLimit.primary_window, rateLimit.secondary_window]),
    ),
    Option.getOrElse(() => []),
  );
  const session = windowLasting(windows, SESSION_WINDOW_SECONDS);
  const weekly = windowLasting(windows, WEEKLY_WINDOW_SECONDS);
  const planType = pipe(
    usage.plan_type,
    Option.map((plan) => plan.toLowerCase()),
    Option.filter((plan) => plan.length > 0),
  );
  const hasCredits = pipe(
    usage.credits,
    Option.flatMap((credits) => credits.has_credits),
    Option.getOrElse(() => false),
  );
  const atLimit = pipe(
    Array.getSomes([session, weekly]),
    Array.some((window) => window.usedPercent >= 100),
  );

  return Option.liftPredicate(
    { session, weekly, scoped: [], usingExtraUsage: atLimit && hasCredits, planType },
    (snapshot) =>
      Option.isSome(snapshot.session) ||
      Option.isSome(snapshot.weekly) ||
      Option.isSome(snapshot.planType),
  );
});
