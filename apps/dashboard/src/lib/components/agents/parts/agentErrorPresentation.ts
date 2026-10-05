import type { AgentErrorData, AgentErrorKind } from "@reintersect/background-jobs/ai";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";

export interface AgentErrorActions {
  readonly retry: boolean;
  readonly reconnect: boolean;
  readonly freshSession: boolean;
}

const RECONNECT_KINDS: readonly AgentErrorKind[] = ["provider-credentials", "provider-billing"];
const REGENERATE_KINDS: readonly AgentErrorKind[] = ["provider-declined", "provider-rejected"];
const NO_ACTIONS: AgentErrorActions = { retry: false, reconnect: false, freshSession: false };

export const errorRecovery = (kind: AgentErrorKind) =>
  Match.value(kind).pipe(
    Match.when("session-unrecoverable", () => "fresh-session" as const),
    Match.when(
      (value) => REGENERATE_KINDS.includes(value),
      () => "regenerate" as const,
    ),
    Match.orElse(() => "continue" as const),
  );

/**
 * `retryable` decides whether the worker retries on its own; it never hides the manual button. A
 * member who topped up their plan or waited out a window knows something the classifier does not.
 */
export const errorActions = ({ kind, phase }: Partial<AgentErrorData>): AgentErrorActions => {
  if (phase !== "failed" || kind === undefined) return NO_ACTIONS;
  if (kind === "session-unrecoverable") return { ...NO_ACTIONS, freshSession: true };

  return { ...NO_ACTIONS, retry: true, reconnect: RECONNECT_KINDS.includes(kind) };
};

const MINUTE = 60;
const HOUR = MINUTE * 60;
const DAY = HOUR * 24;

/** `resetsAt` is the provider's own epoch-second reset, so both sides are seconds here. */
export const formatResetIn = (resetsAtSeconds: number, nowSeconds: number) => {
  const remaining = Math.round(resetsAtSeconds - nowSeconds);

  if (remaining <= 0) return m.common_time_now();
  if (remaining < MINUTE) return m.agents_activity_error_resets_in_seconds({ count: remaining });
  if (remaining < HOUR) {
    return m.common_time_in_minutes({ count: Math.round(remaining / MINUTE) });
  }
  if (remaining < DAY) {
    return m.common_time_in_hours({ count: Math.round(remaining / HOUR) });
  }

  return m.agents_activity_error_resets_in_days({ count: Math.round(remaining / DAY) });
};

export const retryProgress = ({ phase, attempt, maxAttempts }: Partial<AgentErrorData>) =>
  phase === "retrying" && attempt !== undefined && maxAttempts !== undefined
    ? m.agents_activity_error_attempt_progress({ attempt, maxAttempts })
    : undefined;
