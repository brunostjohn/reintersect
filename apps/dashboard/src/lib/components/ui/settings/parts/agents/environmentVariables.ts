export type AgentEnvironmentVariableScope = "personal" | "workspace";

export interface AgentEnvironmentVariableRow {
  readonly id: string;
  readonly key: string;
  readonly updatedAt: Date | number | string;
}

interface ValidateAgentEnvironmentVariableOptions {
  readonly existingKeys: ReadonlyArray<string>;
  readonly key: string;
  readonly originalKey?: string;
  readonly value: string;
  readonly valueRequired: boolean;
}

export const AGENT_ENVIRONMENT_VARIABLE_LIMIT = 100;
export const AGENT_ENVIRONMENT_VARIABLE_MASK = "••••••••••••";
export const AGENT_ENVIRONMENT_VARIABLE_VALUE_LIMIT = 32 * 1024;

const KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

export const validateAgentEnvironmentVariable = ({
  existingKeys,
  key,
  originalKey,
  value,
  valueRequired,
}: ValidateAgentEnvironmentVariableOptions) => {
  const normalizedKey = key.trim();

  if (!normalizedKey) return "Enter a variable name.";
  if (normalizedKey.length > 128) return "Variable names must be 128 characters or fewer.";
  if (!KEY_PATTERN.test(normalizedKey)) {
    return "Use letters, numbers, and underscores, starting with a letter or underscore.";
  }
  if (existingKeys.some((existing) => existing === normalizedKey && existing !== originalKey)) {
    return "A variable with this name already exists.";
  }
  if (valueRequired && !value) return "Enter a value.";
  if (value.length > AGENT_ENVIRONMENT_VARIABLE_VALUE_LIMIT) {
    return "Values must be 32 KB or smaller.";
  }

  return null;
};

export const formatAgentEnvironmentVariableDate = (value: Date | number | string) => {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "recently";

  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
    year: "numeric",
  }).format(date);
};
