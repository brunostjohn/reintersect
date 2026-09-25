import { m } from "@reintersect/copy/messages";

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

  if (!normalizedKey) return m.settings_agents_env_var_validation_name_required();
  if (normalizedKey.length > 128) return m.settings_agents_env_var_validation_name_too_long();
  if (!KEY_PATTERN.test(normalizedKey)) {
    return m.settings_agents_env_var_validation_name_pattern();
  }
  if (existingKeys.some((existing) => existing === normalizedKey && existing !== originalKey)) {
    return m.settings_agents_env_var_validation_name_duplicate();
  }
  if (valueRequired && !value) return m.settings_agents_env_var_validation_value_required();
  if (value.length > AGENT_ENVIRONMENT_VARIABLE_VALUE_LIMIT) {
    return m.settings_agents_env_var_validation_value_too_large();
  }

  return null;
};

export const formatAgentEnvironmentVariableDate = (value: Date | number | string) => {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return m.settings_agents_env_var_updated_recently();

  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
    year: "numeric",
  }).format(date);
};
