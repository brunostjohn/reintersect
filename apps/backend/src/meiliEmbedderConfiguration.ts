import { isDeepStrictEqual } from "node:util";

const DEFAULT_DOCUMENT_TEMPLATE_MAX_BYTES = 400;
const OPENAI_MODEL_DIMENSIONS = {
  "text-embedding-3-large": 3072,
  "text-embedding-3-small": 1536,
} as const;

const normalizeOpenAiDefaults = (value: Record<string, unknown>) => {
  if (
    value.source !== "openAi" ||
    typeof value.model !== "string" ||
    !Object.hasOwn(OPENAI_MODEL_DIMENSIONS, value.model)
  ) {
    return value;
  }

  const model = value.model as keyof typeof OPENAI_MODEL_DIMENSIONS;
  return {
    ...value,
    dimensions: Object.hasOwn(value, "dimensions")
      ? value.dimensions
      : OPENAI_MODEL_DIMENSIONS[model],
    documentTemplateMaxBytes: Object.hasOwn(value, "documentTemplateMaxBytes")
      ? value.documentTemplateMaxBytes
      : DEFAULT_DOCUMENT_TEMPLATE_MAX_BYTES,
  };
};

const normalize = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(normalize);
  if (value === null || typeof value !== "object") return value;

  return normalizeOpenAiDefaults(
    Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== "apiKey")
        .map(([key, nested]) => [key, normalize(nested)]),
    ),
  );
};

export const embedderSettingsMatch = (current: unknown, desired: unknown) =>
  isDeepStrictEqual(normalize(current), normalize(desired));
