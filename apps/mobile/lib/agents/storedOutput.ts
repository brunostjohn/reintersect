import { TOOL_OUTPUT_INLINE_MAX_BYTES } from "@reintersect/database/agentTranscript";
import { Array, Option, Predicate, Schema } from "effect";

export interface StoredConnectorCall {
  readonly index: number;
  readonly toolSlug?: string;
  readonly connectorName?: string;
  readonly successful: boolean;
  readonly error?: string;
  readonly itemCount?: number;
  readonly preview?: string;
}

export type StoredOutputView =
  | {
      readonly kind: "connector";
      readonly error?: string;
      readonly calls: readonly StoredConnectorCall[];
    }
  | { readonly kind: "preview"; readonly preview: string };

export interface CodeBlock {
  readonly language: string;
  readonly content: string;
}

const storedMarker = { outputStored: Schema.Literal(true), bytes: Schema.Number };

const StoredConnectorCallSchema = Schema.Struct({
  index: Schema.Number,
  tool_slug: Schema.optional(Schema.String),
  connector: Schema.optional(Schema.Struct({ name: Schema.String })),
  successful: Schema.Boolean,
  error: Schema.optional(Schema.String),
  itemCount: Schema.optional(Schema.Number),
  preview: Schema.optional(Schema.String),
});

const StoredConnectorOutput = Schema.Struct({
  ...storedMarker,
  error: Schema.optional(Schema.String),
  data: Schema.Struct({ results: Schema.Array(StoredConnectorCallSchema) }),
});

const StoredPreviewOutput = Schema.Struct({ ...storedMarker, preview: Schema.String });

const StoredMarker = Schema.Struct(storedMarker);

export const isStoredOutput = Schema.is(StoredMarker);

export const storedOutputOf = (output: unknown) =>
  Option.orElse(
    Option.map(
      Schema.decodeUnknownOption(StoredConnectorOutput)(output),
      ({ error, data }): StoredOutputView => ({
        kind: "connector",
        ...(error === undefined ? {} : { error }),
        calls: Array.map(data.results, ({ tool_slug, connector, ...call }) => ({
          ...call,
          ...(tool_slug === undefined ? {} : { toolSlug: tool_slug }),
          ...(connector === undefined ? {} : { connectorName: connector.name }),
        })),
      }),
    ),
    () =>
      Option.map(
        Schema.decodeUnknownOption(StoredPreviewOutput)(output),
        ({ preview }): StoredOutputView => ({ kind: "preview", preview }),
      ),
  );

export const partOutput = (part: unknown) =>
  Predicate.hasProperty(part, "output") ? part.output : undefined;

export const hasStoredOutput = (part: unknown) => isStoredOutput(partOutput(part));

export const withOutput = (part: unknown, output: unknown) =>
  Predicate.isRecord(part) ? { ...part, output } : part;

export const codeBlockOf = (value: unknown) => {
  if (Predicate.isNullable(value)) return Option.none<CodeBlock>();
  if (Predicate.isString(value))
    return Option.liftPredicate<CodeBlock>(
      { language: "plaintext", content: value },
      (block) => block.content.trim() !== "",
    );
  if (Predicate.isRecord(value) && Object.keys(value).length === 0) return Option.none<CodeBlock>();

  const content = JSON.stringify(value, null, 2);

  return Option.some<CodeBlock>({
    language: content.length > TOOL_OUTPUT_INLINE_MAX_BYTES ? "plaintext" : "json",
    content,
  });
};
