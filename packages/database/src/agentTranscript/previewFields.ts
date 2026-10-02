import type { TranscriptPreviewDecoder, TranscriptToolPayloadSource } from "#agentTranscript/types";
import { Array, Option, Schema } from "effect";

export const PREVIEW_TEXT_MAX_LENGTH = 512;

export const PREVIEW_COMMAND_MAX_LENGTH = PREVIEW_TEXT_MAX_LENGTH;

const ELLIPSIS = "…";

const HIGH_SURROGATE_FIRST = 0xd8_00;

const HIGH_SURROGATE_LAST = 0xdb_ff;

const isHighSurrogate = (code: number) =>
  code >= HIGH_SURROGATE_FIRST && code <= HIGH_SURROGATE_LAST;

export const truncatePreviewText = (text: string, maxLength = PREVIEW_TEXT_MAX_LENGTH) => {
  if (text.length <= maxLength) return text;

  const cut = Math.max(0, maxLength - ELLIPSIS.length);
  const end = isHighSurrogate(text.charCodeAt(cut - 1)) ? cut - 1 : cut;

  return `${text.slice(0, end)}${ELLIPSIS}`;
};

export const PreviewText = Schema.transform(Schema.String, Schema.String, {
  strict: true,
  decode: (text) => truncatePreviewText(text),
  encode: (text) => text,
});

export const OptionalText = Schema.optional(PreviewText);

export const OptionalNumber = Schema.optional(Schema.Number);

export const OptionalFlag = Schema.optional(Schema.Boolean);

export const PreviewCount = Schema.transform(
  Schema.Array(Schema.Unknown),
  Schema.Array(Schema.Struct({})),
  {
    strict: true,
    decode: (entries) => Array.map(entries, () => ({})),
    encode: (entries) => entries,
  },
);

export const omitted: TranscriptPreviewDecoder = () => Option.some({});

export const slimPayload =
  (input: TranscriptPreviewDecoder, output: TranscriptPreviewDecoder) =>
  (source: TranscriptToolPayloadSource) => ({
    ...(source.input === undefined
      ? {}
      : { input: Option.getOrElse(input(source.input), () => ({})) }),
    ...(source.output === undefined
      ? {}
      : { output: Option.getOrElse(output(source.output), () => ({})) }),
    ...(source.errorText === undefined ? {} : { errorText: truncatePreviewText(source.errorText) }),
  });
