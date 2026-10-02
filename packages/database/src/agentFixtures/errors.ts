import type { AgentErrorData, AgentErrorKind, AgentErrorPhase, AgentModelProvider } from "./types";

export const AGENT_ERROR_PART_ID = "agent-error";

const ERROR_COPY: Record<AgentErrorKind, { title: string; detail: string }> = {
  "provider-overloaded": {
    title: "Claude is overloaded",
    detail: "Anthropic is shedding load right now. Retrying shortly.",
  },
  "provider-rate-limit": {
    title: "Rate limit reached",
    detail: "Too many requests in a short window. The limit clears on its own.",
  },
  "provider-usage-limit": {
    title: "Usage limit reached",
    detail: "This account has used its allowance for the current window.",
  },
  "provider-credentials": {
    title: "Reconnect Claude",
    detail: "The stored credentials were rejected. Signing in again will fix it.",
  },
  "provider-billing": {
    title: "Billing needs attention",
    detail: "The provider declined the request for billing reasons.",
  },
  "provider-rejected": {
    title: "The provider refused this request",
    detail: "The request was rejected before any tokens were generated.",
  },
  "provider-declined": {
    title: "Claude declined this request",
    detail: "Anthropic's safety checks stopped this reply. Try a different model or rephrase.",
  },
  "provider-unavailable": {
    title: "Claude is unreachable",
    detail: "The provider did not respond. This is usually brief.",
  },
  "session-unrecoverable": {
    title: "Couldn't restore Claude Code's session",
    detail:
      "Claude Code's workspace was replaced and its earlier session couldn't be restored. A fresh session keeps this conversation, but Claude Code starts without its earlier working memory.",
  },
  internal: {
    title: "Reintersect ran into an internal error",
    detail: "Reintersect could not finish this turn. The team has been notified.",
  },
};

interface ResetsAtOptions {
  fromMs: number;
  offsetMinutes: number;
}

export const resetsAtSeconds = ({ fromMs, offsetMinutes }: ResetsAtOptions) =>
  Math.floor(fromMs / 1000) + offsetMinutes * 60;

export interface AgentErrorExtras {
  detail?: string;
  resetsAt?: number;
  attempt?: number;
  maxAttempts?: number;
  nextAttemptAt?: number;
  retryable?: boolean;
}

interface AgentErrorPartOptions {
  kind: AgentErrorKind;
  phase: AgentErrorPhase;
  provider?: AgentModelProvider | null;
  extras?: AgentErrorExtras;
}

export const agentErrorData = ({
  kind,
  phase,
  provider = "AnthropicClaudeCode",
  extras = {},
}: AgentErrorPartOptions): AgentErrorData => ({
  kind,
  phase,
  provider,
  title: ERROR_COPY[kind].title,
  detail: extras.detail ?? ERROR_COPY[kind].detail,
  retryable: extras.retryable ?? phase !== "failed",
  ...(extras.resetsAt === undefined ? {} : { resetsAt: extras.resetsAt }),
  ...(extras.attempt === undefined ? {} : { attempt: extras.attempt }),
  ...(extras.maxAttempts === undefined ? {} : { maxAttempts: extras.maxAttempts }),
  ...(extras.nextAttemptAt === undefined ? {} : { nextAttemptAt: extras.nextAttemptAt }),
});

export const agentErrorPart = (options: AgentErrorPartOptions) => ({
  type: "data-agentError" as const,
  id: AGENT_ERROR_PART_ID,
  data: agentErrorData(options),
});
