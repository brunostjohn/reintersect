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
import { ModelProvider } from "@reintersect/database";
import { Array, Match, Option, pipe } from "effect";
import { isAgentErrorPart } from "#exports/ai/index";

export interface ToAgentErrorDataOptions {
  readonly cause: AIProviderCause;
  readonly phase: AgentErrorPhase;
  readonly attempt?: number;
  readonly maxAttempts?: number;
  readonly nextAttemptAt?: number;
}

const vendorName = (provider: ModelProvider) =>
  provider === ModelProvider.AnthropicClaudeCode ? "Anthropic" : "OpenAI";

const modelName = (provider: ModelProvider) =>
  provider === ModelProvider.AnthropicClaudeCode ? "Claude" : "Codex";

const agentName = (provider: ModelProvider) =>
  provider === ModelProvider.AnthropicClaudeCode ? "Claude Code" : "Codex";

const settingsHint = "Reconnect it in Settings → Agents to keep using agents.";

const windowName = (window: AIProviderLimitWindow) =>
  Match.value(window).pipe(
    Match.when("five-hour", () => "five-hour"),
    Match.when("seven-day", () => "weekly"),
    Match.when("seven-day-opus", () => "weekly Opus"),
    Match.when("seven-day-sonnet", () => "weekly Sonnet"),
    Match.when("overage", () => "overage"),
    Match.when("unknown", () => undefined),
    Match.exhaustive,
  );

const limitSentence = (vendor: string, window: AIProviderLimitWindow) => {
  const name = windowName(window);

  return name === undefined
    ? `You've used up your ${vendor} plan's allowance.`
    : `You've used up your ${vendor} plan's ${name} allowance.`;
};

const resetSentence = (resetsAt: Option.Option<number>) =>
  Option.match(resetsAt, {
    onNone: () => "It will reset once the provider's window rolls over.",
    onSome: () => "It resets at the time shown above.",
  });

const accountLimitCopy = ({
  provider,
  window,
  resetsAt,
  promoMessage,
  accountsExhausted,
}: AIProviderUsageLimitReachedCause) =>
  Option.match(accountsExhausted, {
    onNone: () => ({
      title: `${vendorName(provider)} usage limit reached`,
      detail: Option.getOrElse(
        promoMessage,
        () =>
          `${limitSentence(vendorName(provider), window)} ${resetSentence(resetsAt)} This is a limit on your ${vendorName(provider)} plan, not on Reintersect.`,
      ),
    }),
    onSome: (count) => ({
      title: `All ${count} ${vendorName(provider)} accounts reached their limits`,
      detail: `Every ${vendorName(provider)} account you connected is at its plan limit. ${resetSentence(resetsAt)} Add another account in Settings or wait for a reset.`,
    }),
  });

const modelLimitCopy = ({
  provider,
  resetsAt,
  accountsExhausted,
}: AIProviderUsageLimitReachedCause) =>
  Option.match(accountsExhausted, {
    onNone: () => ({
      title: `${vendorName(provider)} limit reached for this model`,
      detail: `This account has used its weekly allowance for this model. Other models still work on it. ${resetSentence(resetsAt)} Switch models or wait for the reset.`,
    }),
    onSome: (count) => ({
      title: `All ${count} ${vendorName(provider)} accounts reached their limit for this model`,
      detail: `Every ${vendorName(provider)} account you connected has used its weekly allowance for this model. Other models still work on them. ${resetSentence(resetsAt)} Switch models or wait for the reset.`,
    }),
  });

interface Copy {
  readonly kind: AgentErrorKind;
  readonly title: string;
  readonly detail?: string;
  readonly retryable: boolean;
  readonly resetsAt?: number;
}

const copyFor = (cause: AIProviderCause): Copy =>
  Match.value(cause).pipe(
    Match.tag("AIProviderOverloadedCause", ({ provider }) => ({
      kind: "provider-overloaded" as const,
      title: `${vendorName(provider)} is overloaded`,
      detail: `${vendorName(provider)} is turning requests away because its servers are at capacity. Nothing is wrong with your account.`,
      retryable: true,
    })),
    Match.tag("AIProviderUnavailableCause", ({ provider }) => ({
      kind: "provider-unavailable" as const,
      title: `${vendorName(provider)} couldn't complete the request`,
      detail: `${vendorName(provider)} failed to serve this request. Nothing is wrong with your account.`,
      retryable: true,
    })),
    Match.tag("AIProviderRateLimitedCause", ({ provider, window, resetsAt }) => ({
      kind: "provider-rate-limit" as const,
      title: `${vendorName(provider)} is rate limiting you`,
      detail: `${vendorName(provider)} is throttling requests on this account. ${limitSentence(vendorName(provider), window)}`,
      retryable: true,
      resetsAt: Option.getOrUndefined(resetsAt),
    })),
    Match.tag("AIProviderUsageLimitReachedCause", (usageLimit) => ({
      kind: "provider-usage-limit" as const,
      ...(usageLimit.scope === "model" ? modelLimitCopy(usageLimit) : accountLimitCopy(usageLimit)),
      retryable: false,
      resetsAt: Option.getOrUndefined(usageLimit.resetsAt),
    })),
    Match.tag("AIProviderCredentialsRejectedCause", ({ provider, revoked }) => ({
      kind: "provider-credentials" as const,
      title: `${vendorName(provider)} rejected your connection`,
      detail: revoked
        ? `${vendorName(provider)} revoked the token Reintersect had for this account. ${settingsHint}`
        : `${vendorName(provider)} would not accept the stored credentials. ${settingsHint}`,
      retryable: false,
    })),
    Match.tag("AIProviderBillingCause", ({ provider }) => ({
      kind: "provider-billing" as const,
      title: `${vendorName(provider)} needs billing attention`,
      detail: `${vendorName(provider)} will not serve this request until the account's plan or credits are sorted out on their side.`,
      retryable: false,
    })),
    Match.tag("AIProviderRequestRejectedCause", ({ provider, providerErrorType }) => ({
      kind: "provider-rejected" as const,
      title: `${vendorName(provider)} rejected the request`,
      detail: Option.match(providerErrorType, {
        onNone: () => `${vendorName(provider)} refused this request.`,
        onSome: (type) => `${vendorName(provider)} refused this request (${type}).`,
      }),
      retryable: false,
    })),
    Match.exhaustive,
  );

export const toAgentErrorData = ({
  cause,
  phase,
  attempt,
  maxAttempts,
  nextAttemptAt,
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
    retryable: copy.retryable,
  };
};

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
  title: `${modelName(provider)} declined this request`,
  detail: `${vendorName(provider)}'s safety checks stopped this reply. Try a different model or rephrase.`,
  retryable: false,
});

export const sessionUnrecoverableAgentError = (provider: ModelProvider): AgentErrorData => ({
  kind: "session-unrecoverable",
  phase: "failed",
  provider,
  title: `Couldn't restore ${agentName(provider)}'s session`,
  detail: `${agentName(provider)}'s workspace was replaced and its earlier session couldn't be restored. A fresh session keeps this conversation, but ${agentName(provider)} starts without its earlier working memory.`,
  retryable: false,
});

export const internalAgentError = (detail?: string): AgentErrorData => ({
  kind: "internal",
  phase: "failed",
  provider: null,
  title: "Reintersect couldn't finish this response",
  ...(detail !== undefined && { detail }),
  retryable: true,
});
