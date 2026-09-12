import { Schema } from "effect";
import { ModelProviderSchema } from "./modelProvider";

export const InputModality = Schema.Literal("text", "image", "pdf");
export type InputModality = Schema.Schema.Type<typeof InputModality>;

export const ReasoningEffort = Schema.Literal("low", "medium", "high", "max", "xhigh");
export type ReasoningEffort = Schema.Schema.Type<typeof ReasoningEffort>;

export const ModelDetails = Schema.Struct({
  provider: ModelProviderSchema,
  id: Schema.String,
  displayName: Schema.String,
  description: Schema.optional(Schema.String),
  /** Codex `context_window` / Anthropic `max_input_tokens`. */
  contextWindow: Schema.optional(Schema.Number),
  /** Anthropic `max_tokens`. */
  maxOutputTokens: Schema.optional(Schema.Number),
  /** Anthropic `created_at` (RFC 3339). */
  createdAt: Schema.optional(Schema.String),
  inputModalities: Schema.optional(Schema.Array(InputModality)),
  reasoningEfforts: Schema.optional(Schema.Array(ReasoningEffort)),
  /** Codex `default_reasoning_level`, when it is an effort we can select. */
  defaultReasoningEffort: Schema.optional(ReasoningEffort),
  /** Codex `supports_reasoning_summary_parameter`; unset means `reasoning.summary` is accepted. */
  supportsReasoningSummary: Schema.optional(Schema.Boolean),
  /** Codex `support_verbosity`; unset means `text.verbosity` is accepted. */
  supportsVerbosity: Schema.optional(Schema.Boolean),
});
export type ModelDetails = Schema.Schema.Type<typeof ModelDetails>;
