import { Array, Predicate, Record } from "effect";
import { safeJson } from "#services/aiObservability/messages/postHog";
import { redactDeep, truncateString } from "#services/aiObservability/payloadBudget";
import { sanitizeTelemetryValue } from "#utils/axiomEffectLogger";
import { redactSecrets } from "#utils/redactSecrets";

export const TOOL_INPUT_BUDGET_BYTES = 2000;
export const TOOL_OUTPUT_BUDGET_BYTES = 2000;
export const TOOL_TEXT_LIMIT = 300;

const boundedText = (value: string) => truncateString(redactSecrets(value), TOOL_TEXT_LIMIT);

const boundStrings = (value: unknown): unknown => {
  if (Predicate.isString(value)) return boundedText(value);
  if (Array.isArray(value)) return Array.map(value, boundStrings);
  if (Predicate.isRecord(value)) return Record.map(value, boundStrings);

  return value;
};

export const boundedToolState = (value: unknown, budgetBytes: number) => {
  if (value === undefined) return undefined;

  const sanitized = boundStrings(sanitizeTelemetryValue(redactDeep(value)));

  return truncateString(safeJson(sanitized), budgetBytes);
};
