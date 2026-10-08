import { Schema } from "effect";

export const ENRICHED_HTML_ENCODE_ERROR_REASONS = [
  "unsupportedNode",
  "unsupportedMark",
  "unknownEmoji",
  "invalidStructure",
] as const;

export class EnrichedHtmlEncodeError extends Schema.TaggedError<EnrichedHtmlEncodeError>()(
  "EnrichedHtmlEncodeError",
  {
    reason: Schema.Literal(...ENRICHED_HTML_ENCODE_ERROR_REASONS),
    context: Schema.String,
  },
) {}

export const ENRICHED_HTML_PARSE_ERROR_REASONS = [
  "unknownTag",
  "unexpectedTag",
  "unexpectedText",
  "unbalancedTag",
  "unknownEntity",
  "invalidAttribute",
  "checkboxList",
  "imageTag",
  "malformedTag",
] as const;

export class EnrichedHtmlParseError extends Schema.TaggedError<EnrichedHtmlParseError>()(
  "EnrichedHtmlParseError",
  {
    reason: Schema.Literal(...ENRICHED_HTML_PARSE_ERROR_REASONS),
    context: Schema.String,
  },
) {}
