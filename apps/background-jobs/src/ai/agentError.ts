import type {
  AIProviderCause,
  AIProviderLimitWindow,
  AIProviderUsageLimitReachedCause,
} from "@reintersect/effect/errors";
import type {
  AgentErrorData,
  AgentErrorKind,
  AgentErrorPart,
  AgentErrorPhase,
  AgentUIMessage,
} from "#exports/ai/index";
import { m } from "@reintersect/copy/messages";
import { ModelProvider } from "@reintersect/database";
import { Array, Match, Option, pipe } from "effect";
import { isAgentErrorPart } from "#exports/ai/index";

export interface ToAgentErrorDataOptions {
  readonly cause: AIProviderCause;
  readonly phase: AgentErrorPhase;
  readonly attempt?: number;
  readonly maxAttempts?: number;
  readonly nextAttemptAt?: number;
  readonly failedStreamId?: string;
}

export const vendorName = (provider: ModelProvider) =>
  provider === ModelProvider.AnthropicClaudeCode ? "Anthropic" : "OpenAI";

const modelName = (provider: ModelProvider) =>
  provider === ModelProvider.AnthropicClaudeCode ? "Claude" : "Codex";

const windowName = (window: AIProviderLimitWindow) =>
  Match.value(window).pipe(
    Match.when("five-hour", () => Option.some(m.agents_errors_window_five_hour())),
    Match.when("seven-day", () => Option.some(m.agents_errors_window_weekly())),
    Match.when("seven-day-opus", () => Option.some(m.agents_errors_window_weekly_opus())),
    Match.when("seven-day-sonnet", () => Option.some(m.agents_errors_window_weekly_sonnet())),
    Match.when("overage", () => Option.some(m.agents_errors_window_overage())),
    Match.when("unknown", () => Option.none<string>()),
    Match.exhaustive,
  );

const allowanceSentence = (vendor: string, window: AIProviderLimitWindow) =>
  Option.match(windowName(window), {
    onNone: () => m.agents_errors_allowance_used({ vendor }),
    onSome: (name) => m.agents_errors_allowance_used_window({ vendor, window: name }),
  });

const resetSentences = (vendor: string, resetsAt: Option.Option<number>) =>
  Option.match(resetsAt, {
    onNone: () => [m.agents_errors_reset_unknown({ vendor })],
    onSome: (): ReadonlyArray<string> => [],
  });

const accountLimitCopy = ({
  provider,
  window,
  resetsAt,
  promoMessage,
  accountsExhausted,
}: AIProviderUsageLimitReachedCause) => {
  const vendor = vendorName(provider);

  return Option.match(accountsExhausted, {
    onNone: () => ({
      title: m.agents_errors_usage_limit_title({ vendor }),
      detail: Option.getOrElse(promoMessage, () =>
        [
          allowanceSentence(vendor, window),
          ...resetSentences(vendor, resetsAt),
          m.agents_errors_usage_limit_not_reintersect({ vendor }),
        ].join(" "),
      ),
    }),
    onSome: (count) => ({
      title: m.agents_errors_usage_limit_all_title({ count, vendor }),
      detail: m.agents_errors_usage_limit_all_detail({ vendor }),
    }),
  });
};

const modelLimitCopy = ({ provider, accountsExhausted }: AIProviderUsageLimitReachedCause) => {
  const vendor = vendorName(provider);

  return Option.match(accountsExhausted, {
    onNone: () => ({
      title: m.agents_errors_model_limit_title({ vendor }),
      detail: m.agents_errors_model_limit_detail(),
    }),
    onSome: (count) => ({
      title: m.agents_errors_model_limit_all_title({ count, vendor }),
      detail: m.agents_errors_model_limit_all_detail({ vendor }),
    }),
  });
};

interface RejectedDetailOptions {
  readonly vendor: string;
  readonly providerErrorType: Option.Option<string>;
  readonly providerMessage: Option.Option<string>;
}

const rejectedDetail = ({ vendor, providerErrorType, providerMessage }: RejectedDetailOptions) =>
  pipe(
    Option.map(providerMessage, (message) =>
      m.agents_errors_rejected_message_detail({ vendor, message }),
    ),
    Option.orElse(() =>
      Option.map(providerErrorType, (type) =>
        m.agents_errors_rejected_type_detail({ vendor, type }),
      ),
    ),
    Option.getOrElse(() => m.agents_errors_rejected_detail({ vendor })),
  );

interface Copy {
  readonly kind: AgentErrorKind;
  readonly title: string;
  readonly detail?: string;
  readonly retryable: boolean;
  readonly resetsAt?: number;
}

const copyFor = (cause: AIProviderCause): Copy => {
  const vendor = vendorName(cause.provider);

  return Match.value(cause).pipe(
    Match.tag("AIProviderOverloadedCause", () => ({
      kind: "provider-overloaded" as const,
      title: m.agents_errors_overloaded_title({ vendor }),
      detail: m.agents_errors_overloaded_detail({ vendor }),
      retryable: true,
    })),
    Match.tag("AIProviderUnavailableCause", () => ({
      kind: "provider-unavailable" as const,
      title: m.agents_errors_unavailable_title({ vendor }),
      detail: m.agents_errors_unavailable_detail({ vendor }),
      retryable: true,
    })),
    Match.tag("AIProviderRateLimitedCause", ({ window, resetsAt }) => ({
      kind: "provider-rate-limit" as const,
      title: m.agents_errors_rate_limited_title({ vendor }),
      detail: [
        m.agents_errors_rate_limited_detail({ vendor }),
        allowanceSentence(vendor, window),
      ].join(" "),
      retryable: true,
      resetsAt: Option.getOrUndefined(resetsAt),
    })),
    Match.tag("AIProviderUsageLimitReachedCause", (usageLimit) => ({
      kind: "provider-usage-limit" as const,
      ...(usageLimit.scope === "model" ? modelLimitCopy(usageLimit) : accountLimitCopy(usageLimit)),
      retryable: false,
      resetsAt: Option.getOrUndefined(usageLimit.resetsAt),
    })),
    Match.tag("AIProviderCredentialsRejectedCause", ({ revoked }) => ({
      kind: "provider-credentials" as const,
      title: m.agents_errors_credentials_title({ vendor }),
      detail: revoked
        ? m.agents_errors_credentials_revoked_detail({ vendor })
        : m.agents_errors_credentials_detail({ vendor }),
      retryable: false,
    })),
    Match.tag("AIProviderBillingCause", () => ({
      kind: "provider-billing" as const,
      title: m.agents_errors_billing_title({ vendor }),
      detail: m.agents_errors_billing_detail({ vendor }),
      retryable: false,
    })),
    Match.tag("AIProviderRequestRejectedCause", ({ providerErrorType, providerMessage }) => ({
      kind: "provider-rejected" as const,
      title: m.agents_errors_rejected_title({ vendor }),
      detail: rejectedDetail({ vendor, providerErrorType, providerMessage }),
      retryable: false,
    })),
    Match.exhaustive,
  );
};

export const toAgentErrorData = ({
  cause,
  phase,
  attempt,
  maxAttempts,
  nextAttemptAt,
  failedStreamId,
}: ToAgentErrorDataOptions): AgentErrorData => {
  const copy = copyFor(cause);

  return {
    kind: copy.kind,
    phase,
    provider: cause.provider,
    title: copy.title,
    ...(copy.detail !== undefined && { detail: copy.detail }),
    ...(copy.resetsAt !== undefined && { resetsAt: copy.resetsAt }),
    ...(attempt !== undefined && { attempt }),
    ...(maxAttempts !== undefined && { maxAttempts }),
    ...(nextAttemptAt !== undefined && { nextAttemptAt }),
    ...(failedStreamId !== undefined && { failedStreamId }),
    retryable: copy.retryable,
  };
};

export interface ScheduledResumeAgentErrorOptions {
  readonly cause: AIProviderUsageLimitReachedCause;
  readonly resumeAt: number;
}

export const scheduledResumeAgentError = ({
  cause,
  resumeAt,
}: ScheduledResumeAgentErrorOptions): AgentErrorData => ({
  ...toAgentErrorData({ cause, phase: "failed", attempt: 1, nextAttemptAt: resumeAt }),
  detail: Option.match(cause.accountsExhausted, {
    onNone: () => m.agents_account_limits_resume_one({ vendor: vendorName(cause.provider) }),
    onSome: () => m.agents_account_limits_resume_all({ vendor: vendorName(cause.provider) }),
  }),
});

export const endedInFailure = (message: AgentUIMessage) =>
  message.parts.some((part) => isAgentErrorPart(part) && part.data.phase === "failed");

const isFailedErrorPart = (part: AgentUIMessage["parts"][number]): part is AgentErrorPart =>
  isAgentErrorPart(part) && part.data.phase === "failed";

export const priorReplyFailure = (message: AgentUIMessage | undefined) =>
  pipe(
    Option.fromNullable(message),
    Option.flatMap((reply) => Array.findFirst(reply.parts, isFailedErrorPart)),
    Option.map((part) => part.data),
    Option.getOrUndefined,
  );

export const declinedAgentError = (provider: ModelProvider): AgentErrorData => ({
  kind: "provider-declined",
  phase: "failed",
  provider,
  title: m.agents_errors_declined_title({ model: modelName(provider) }),
  detail: m.agents_errors_declined_detail({ vendor: vendorName(provider) }),
  retryable: false,
});
