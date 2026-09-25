import { m } from "@reintersect/copy/messages";
import { Match, Predicate } from "effect";

export type AgentEnvironmentVariableFailureKind = "duplicate" | "limit" | "notFound" | "unknown";

export interface AgentEnvironmentVariableFailure {
  readonly kind: AgentEnvironmentVariableFailureKind;
  readonly line: string;
}

export const AGENT_ENVIRONMENT_VARIABLE_SAVE_FAILED_LINE = m.settings_agents_env_vars_save_failed();

export const AGENT_ENVIRONMENT_VARIABLE_DELETE_FAILED_LINE =
  m.settings_agents_env_vars_delete_failed();

type AgentEnvironmentVariableRpcFailure =
  | { readonly _tag: "AgentEnvironmentVariableDuplicateError"; readonly key: string }
  | { readonly _tag: "AgentEnvironmentVariableLimitError" }
  | { readonly _tag: "AgentEnvironmentVariableNotFoundError" }
  | { readonly _tag: string };

interface AgentEnvironmentVariableFailureEnvelope {
  readonly _tag: "EffectQueryFailure";
  readonly failure: AgentEnvironmentVariableRpcFailure;
}

const isFailureEnvelope = (error: unknown): error is AgentEnvironmentVariableFailureEnvelope =>
  Predicate.isRecord(error) &&
  error._tag === "EffectQueryFailure" &&
  Predicate.isRecord(error.failure) &&
  Predicate.isString(error.failure._tag);

export const agentEnvironmentVariableFailure = (
  error: unknown,
  fallbackLine: string,
): AgentEnvironmentVariableFailure => {
  if (!isFailureEnvelope(error)) return { kind: "unknown", line: fallbackLine };

  return Match.value(error.failure).pipe(
    Match.tag("AgentEnvironmentVariableDuplicateError", ({ key }) => ({
      kind: "duplicate" as const,
      line: m.settings_agents_env_vars_duplicate_error({ key }),
    })),
    Match.tag("AgentEnvironmentVariableLimitError", () => ({
      kind: "limit" as const,
      line: m.settings_agents_env_vars_limit_error(),
    })),
    Match.tag("AgentEnvironmentVariableNotFoundError", () => ({
      kind: "notFound" as const,
      line: m.settings_agents_env_vars_not_found_error(),
    })),
    Match.orElse(() => ({ kind: "unknown" as const, line: fallbackLine })),
  );
};
