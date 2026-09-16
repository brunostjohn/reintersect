import type { AgentErrorData, AgentErrorKind } from "@reintersect/background-jobs/ai";

export interface AgentErrorActions {
  readonly retry: boolean;
  readonly reconnect: boolean;
}

const RECONNECT_KINDS: readonly AgentErrorKind[] = ["provider-credentials", "provider-billing"];
const REGENERATE_KINDS: readonly AgentErrorKind[] = ["provider-declined", "provider-rejected"];

export const errorRecovery = (kind: AgentErrorKind) =>
  REGENERATE_KINDS.includes(kind) ? ("regenerate" as const) : ("continue" as const);

/**
 * `retryable` decides whether the worker retries on its own; it never hides the manual button. A
 * member who topped up their plan or waited out a window knows something the classifier does not.
 */
export const errorActions = ({ kind, phase }: AgentErrorData): AgentErrorActions =>
  phase === "failed"
    ? { retry: true, reconnect: RECONNECT_KINDS.includes(kind) }
    : { retry: false, reconnect: false };

const MINUTE = 60;
const HOUR = MINUTE * 60;
const DAY = HOUR * 24;

const plural = (count: number, unit: string) => `${count} ${unit}${count === 1 ? "" : "s"}`;

/** `resetsAt` is the provider's own epoch-second reset, so both sides are seconds here. */
export const formatResetIn = (resetsAtSeconds: number, nowSeconds: number) => {
  const remaining = Math.round(resetsAtSeconds - nowSeconds);

  if (remaining <= 0) return "now";
  if (remaining < MINUTE) return `in ${plural(remaining, "second")}`;
  if (remaining < HOUR) return `in ${plural(Math.round(remaining / MINUTE), "minute")}`;
  if (remaining < DAY) return `in ${plural(Math.round(remaining / HOUR), "hour")}`;

  return `in ${plural(Math.round(remaining / DAY), "day")}`;
};

export const retryProgress = ({ phase, attempt, maxAttempts }: AgentErrorData) =>
  phase === "retrying" && attempt !== undefined && maxAttempts !== undefined
    ? `Attempt ${attempt} of ${maxAttempts}`
    : undefined;
