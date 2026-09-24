import type { CreateCodexOptions } from "#ai/adapters/codex/types";
import { Array, Predicate, pipe, Struct } from "effect";
import {
  DEFAULT_CODEX_INSTRUCTIONS,
  DEFAULT_REASONING_EFFORT,
  DEFAULT_REASONING_SUMMARY,
  DEFAULT_TEXT_VERBOSITY,
  REASONING_ENCRYPTED_CONTENT,
} from "#ai/adapters/codex/constants";

export type ResponsesBody = Record<string, unknown>;

const recordOrEmpty = (value: unknown) => (Predicate.isRecord(value) ? value : {});

const ITEM_REFERENCE_REJECTION =
  "Codex responses request carries item references; the SDK must run with store: false so assistant history is sent inline";

const isItemReference = (item: unknown) =>
  Predicate.isRecord(item) && item.type === "item_reference";

const stripServerIds = (input: ReadonlyArray<unknown>) => {
  if (Array.some(input, isItemReference)) throw new Error(ITEM_REFERENCE_REJECTION);

  return Array.map(input, (item) => (Predicate.isRecord(item) ? Struct.omit(item, "id") : item));
};

const buildReasoning = (body: ResponsesBody, options: CreateCodexOptions) => {
  const { summary, ...reasoning } = {
    effort: options.reasoningEffort ?? DEFAULT_REASONING_EFFORT,
    summary: options.reasoningSummary ?? DEFAULT_REASONING_SUMMARY,
    ...recordOrEmpty(body.reasoning),
  };

  return options.model?.supportsReasoningSummary === false ? reasoning : { ...reasoning, summary };
};

const buildText = (body: ResponsesBody, options: CreateCodexOptions) => {
  const { verbosity, ...text } = {
    verbosity: options.textVerbosity ?? DEFAULT_TEXT_VERBOSITY,
    ...recordOrEmpty(body.text),
  };

  return options.model?.supportsVerbosity === false ? text : { ...text, verbosity };
};

const buildInclude = (body: ResponsesBody) =>
  pipe(
    Array.isArray(body.include) ? body.include : [],
    Array.filter(Predicate.isString),
    Array.append(REASONING_ENCRYPTED_CONTENT),
    Array.dedupe,
  );

export const normalizeResponsesBody = (body: ResponsesBody, options: CreateCodexOptions) => {
  const {
    max_output_tokens: _maxOutputTokens,
    max_completion_tokens: _maxCompletionTokens,
    text: _text,
    ...rest
  } = body;
  const text = buildText(body, options);
  const serviceTier = Predicate.isString(body.service_tier)
    ? body.service_tier
    : options.serviceTier;

  return {
    ...rest,
    instructions: Predicate.isString(body.instructions)
      ? body.instructions
      : (options.instructions ?? DEFAULT_CODEX_INSTRUCTIONS),
    store: false,
    stream: true,
    reasoning: buildReasoning(body, options),
    include: buildInclude(body),
    ...(Array.isArray(body.input) ? { input: stripServerIds(body.input) } : {}),
    ...(Object.keys(text).length > 0 ? { text } : {}),
    ...(serviceTier === undefined ? {} : { service_tier: serviceTier }),
  };
};
