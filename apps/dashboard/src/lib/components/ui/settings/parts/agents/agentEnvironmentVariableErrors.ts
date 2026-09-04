import { Match, Predicate } from "effect";

export type AgentEnvironmentVariableFailureKind = "duplicate" | "limit" | "notFound" | "unknown";

export interface AgentEnvironmentVariableFailure {
  readonly kind: AgentEnvironmentVariableFailureKind;
  readonly line: string;
}

export const AGENT_ENVIRONMENT_VARIABLE_SAVE_FAILED_LINE =
  "Saving that variable didn't work. Try again.";

export const AGENT_ENVIRONMENT_VARIABLE_DELETE_FAILED_LINE =
  "Deleting that variable didn't work. Try again.";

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
      line: `A variable named ${key} already exists.`,
    })),
    Match.tag("AgentEnvironmentVariableLimitError", () => ({
      kind: "limit" as const,
      line: "This workspace is at its variable limit.",
    })),
    Match.tag("AgentEnvironmentVariableNotFoundError", () => ({
      kind: "notFound" as const,
      line: "That variable was already removed.",
    })),
    Match.orElse(() => ({ kind: "unknown" as const, line: fallbackLine })),
  );
};
