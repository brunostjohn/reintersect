import type { SpecificsWithoutDBAKeys } from "#types/modelAuth";
import { HttpClient, HttpClientResponse } from "@effect/platform";
import { Array, DateTime, Effect, Option, pipe, Schema, String } from "effect";
import { familyLabel } from "#services/modelAccounts/modelFamily";
import {
  claudeOAuthRequest,
  claudePlan,
  fetchClaudeProfile,
} from "#services/userModelCredentials/adapters/claudeCode/profile";
import { wrapRequestEffectErrors } from "#services/userModelCredentials/adapters/utils";

const ClaudeUsageWindowSchema = Schema.Struct({
  utilization: Schema.optionalWith(Schema.Number, { nullable: true, as: "Option" }),
  resets_at: Schema.optionalWith(Schema.String, { nullable: true, as: "Option" }),
});

const ClaudeUsageLimitSchema = Schema.Struct({
  kind: Schema.optionalWith(Schema.String, { nullable: true, as: "Option" }),
  percent: Schema.optionalWith(Schema.Number, { nullable: true, as: "Option" }),
  resets_at: Schema.optionalWith(Schema.String, { nullable: true, as: "Option" }),
  scope: Schema.optionalWith(
    Schema.Struct({
      model: Schema.optionalWith(
        Schema.Struct({
          display_name: Schema.optionalWith(Schema.String, { nullable: true, as: "Option" }),
        }),
        { nullable: true, as: "Option" },
      ),
    }),
    { nullable: true, as: "Option" },
  ),
});

const ClaudeUsageResponseSchema = Schema.Struct({
  five_hour: Schema.optionalWith(ClaudeUsageWindowSchema, { nullable: true, as: "Option" }),
  seven_day: Schema.optionalWith(ClaudeUsageWindowSchema, { nullable: true, as: "Option" }),
  seven_day_opus: Schema.optionalWith(ClaudeUsageWindowSchema, { nullable: true, as: "Option" }),
  seven_day_sonnet: Schema.optionalWith(ClaudeUsageWindowSchema, { nullable: true, as: "Option" }),
  limits: Schema.optionalWith(Schema.Array(ClaudeUsageLimitSchema), {
    nullable: true,
    as: "Option",
  }),
  extra_usage: Schema.optionalWith(
    Schema.Struct({
      is_enabled: Schema.optionalWith(Schema.Boolean, { nullable: true, as: "Option" }),
    }),
    { nullable: true, as: "Option" },
  ),
});

const resetDate = (resetsAt: Option.Option<string>) =>
  pipe(
    resetsAt,
    Option.flatMap((reset) => DateTime.make(reset)),
    Option.map(DateTime.toDate),
  );

const toUsageWindow = (window: typeof ClaudeUsageWindowSchema.Type) =>
  Option.map(window.utilization, (usedPercent) => ({
    usedPercent,
    resetsAt: resetDate(window.resets_at),
  }));

const toScopedUsage = (limit: typeof ClaudeUsageLimitSchema.Type) =>
  pipe(
    Option.all({
      label: pipe(
        limit.scope,
        Option.flatMap((scope) => scope.model),
        Option.flatMap((model) => model.display_name),
        Option.map(String.trim),
        Option.filter(String.isNonEmpty),
      ),
      usedPercent: limit.percent,
    }),
    Option.filter(() => Option.contains(limit.kind, "weekly_scoped")),
    Option.map(({ label, usedPercent }) => ({
      family: label.toLowerCase(),
      label,
      usedPercent,
      resetsAt: resetDate(limit.resets_at),
    })),
  );

const legacyScopedUsage = (
  family: string,
  window: Option.Option<typeof ClaudeUsageWindowSchema.Type>,
) =>
  pipe(
    Option.flatMap(window, toUsageWindow),
    Option.map((usage) => ({ family, label: familyLabel(family), ...usage })),
  );

const scopedUsage = (usage: typeof ClaudeUsageResponseSchema.Type) =>
  pipe(
    Option.getOrElse(usage.limits, () => []),
    Array.filterMap(toScopedUsage),
    Array.appendAll(
      Array.getSomes([
        legacyScopedUsage("opus", usage.seven_day_opus),
        legacyScopedUsage("sonnet", usage.seven_day_sonnet),
      ]),
    ),
    Array.dedupeWith((left, right) => left.family === right.family),
  );

export const fetchClaudeCodeUsage = Effect.fn("ClaudeCodeAdapter.fetchUsage")(function* ({
  accessToken,
}: SpecificsWithoutDBAKeys<"AnthropicClaudeCode">) {
  const client = HttpClient.filterStatusOk(yield* HttpClient.HttpClient);

  const [usage, planType] = yield* Effect.all(
    [
      client
        .execute(claudeOAuthRequest("/api/oauth/usage", accessToken))
        .pipe(
          Effect.andThen(HttpClientResponse.schemaBodyJson(ClaudeUsageResponseSchema)),
          wrapRequestEffectErrors,
        ),
      fetchClaudeProfile(accessToken).pipe(
        Effect.map((profile) =>
          pipe(
            profile.organization,
            Option.flatMap(claudePlan),
            Option.map((plan) => plan.planType),
          ),
        ),
        Effect.catchTag("UserModelCredentialsAdapterError", (error) =>
          Effect.logWarning("Claude profile is unavailable; the plan type stays unknown", {
            cause: error.cause._tag,
          }).pipe(Effect.as(Option.none())),
        ),
      ),
    ],
    { concurrency: 2 },
  );

  const session = Option.flatMap(usage.five_hour, toUsageWindow);
  const weekly = Option.flatMap(usage.seven_day, toUsageWindow);
  const scoped = scopedUsage(usage);
  const extraUsageEnabled = pipe(
    usage.extra_usage,
    Option.flatMap((extraUsage) => extraUsage.is_enabled),
    Option.getOrElse(() => false),
  );
  const atLimit = pipe(
    Array.getSomes([session, weekly]),
    Array.some((window) => window.usedPercent >= 100),
  );

  return Option.liftPredicate(
    { session, weekly, scoped, usingExtraUsage: atLimit && extraUsageEnabled, planType },
    (snapshot) =>
      Option.isSome(snapshot.session) ||
      Option.isSome(snapshot.weekly) ||
      Array.isNonEmptyReadonlyArray(snapshot.scoped) ||
      Option.isSome(snapshot.planType),
  );
});
