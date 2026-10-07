import { Schema } from "effect";

const OptionalNumber = Schema.optionalWith(Schema.Number, { nullable: true });

const OptionalString = Schema.optionalWith(Schema.String, { nullable: true });

const OptionalBoolean = Schema.optionalWith(Schema.Boolean, { nullable: true });

const ClaudeStatus = Schema.Literal("allowed", "allowed_warning", "rejected");

const ClaudeWindow = Schema.Struct({ utilization: Schema.Number, resetsAt: Schema.Number });

const OptionalClaudeWindow = Schema.optionalWith(ClaudeWindow, { nullable: true });

const ClaudeRateLimitInfo = Schema.Struct({
  status: ClaudeStatus,
  resetsAt: OptionalNumber,
  rateLimitType: Schema.optionalWith(
    Schema.Literal(
      "five_hour",
      "seven_day",
      "seven_day_opus",
      "seven_day_sonnet",
      "seven_day_overage_included",
      "overage",
    ),
    { nullable: true },
  ),
  utilization: OptionalNumber,
  overageStatus: Schema.optionalWith(ClaudeStatus, { nullable: true }),
  isUsingOverage: OptionalBoolean,
  unifiedWindows: Schema.optionalWith(
    Schema.Struct({
      five_hour: OptionalClaudeWindow,
      seven_day: OptionalClaudeWindow,
      seven_day_overage_included: OptionalClaudeWindow,
    }),
    { nullable: true },
  ),
});

const CodexWindow = Schema.Struct({
  usedPercent: Schema.Number,
  windowMinutes: OptionalNumber,
  resetsAt: OptionalNumber,
});

const OptionalCodexWindow = Schema.optionalWith(CodexWindow, { nullable: true });

const CodexRateLimits = Schema.Struct({
  type: Schema.Literal("reintersect_codex_rate_limits"),
  limitId: OptionalString,
  planType: OptionalString,
  rateLimitReachedType: OptionalString,
  hasCredits: OptionalBoolean,
  primary: OptionalCodexWindow,
  secondary: OptionalCodexWindow,
  session: OptionalCodexWindow,
  weekly: OptionalCodexWindow,
});

const CodexLimit = Schema.Struct({
  type: Schema.Literal("reintersect_codex_limit"),
  kind: Schema.Literal("usage_limit", "rate_limit"),
  willRetry: Schema.Boolean,
  resetsAt: OptionalNumber,
  usedPercent: OptionalNumber,
  limitId: OptionalString,
});

export const HarnessAccountSignal = Schema.Union(
  Schema.Struct({
    type: Schema.Literal("rate_limit_event"),
    rate_limit_info: ClaudeRateLimitInfo,
  }).pipe(Schema.attachPropertySignature("_tag", "ClaudeRateLimit")),
  CodexRateLimits.pipe(Schema.attachPropertySignature("_tag", "CodexRateLimits")),
  CodexLimit.pipe(Schema.attachPropertySignature("_tag", "CodexLimit")),
);

export type HarnessAccountSignal = typeof HarnessAccountSignal.Type;

export type ClaudeRateLimitInfo = typeof ClaudeRateLimitInfo.Type;

export type ClaudeWindow = typeof ClaudeWindow.Type;

export type CodexWindow = typeof CodexWindow.Type;

export type CodexRateLimits = typeof CodexRateLimits.Type;

export type CodexLimit = typeof CodexLimit.Type;
