import type {
  StoredConnectorCall,
  StoredConnectorOutput,
  StoredToolOutputMarker,
  StoredToolOutputPreview,
} from "#agentTranscript/types";
import { Array, Option, Predicate, pipe, Schema, String } from "effect";
import { ConnectorExecuteItemFields } from "#agentTranscript/executeEnvelope";
import { truncatePreviewText } from "#agentTranscript/previewFields";
import { readableMcpData } from "#agentTranscript/untrustedContent";
import { webSearchResponseSources } from "#agentTranscript/webSearch";

export const TOOL_OUTPUT_PREVIEW_MAX_LENGTH = 2048;

const ConnectorResult = Schema.Struct({
  index: Schema.Number,
  tool_slug: Schema.optional(Schema.NullOr(Schema.String)),
  error: Schema.optional(Schema.Unknown),
  response: Schema.optional(Schema.Unknown),
});

const ConnectorResponse = Schema.Struct({
  successful: Schema.optional(Schema.Unknown),
  error: Schema.optional(Schema.Unknown),
  data: Schema.optional(Schema.Unknown),
});

const ConnectorOutput = Schema.Struct({
  successful: Schema.optional(Schema.Unknown),
  error: Schema.optional(Schema.Unknown),
  data: Schema.optional(
    Schema.NullOr(
      Schema.Struct({
        results: Schema.optional(Schema.Array(Schema.Unknown)),
        total_count: Schema.optional(Schema.Number),
        success_count: Schema.optional(Schema.Number),
        error_count: Schema.optional(Schema.Number),
      }),
    ),
  ),
});

const ParsedJson = Schema.parseJson();

const isUnknownArray = Schema.is(Schema.Array(Schema.Unknown));

export const outputPreview = (value: unknown) =>
  truncatePreviewText(
    Predicate.isString(value) ? value : JSON.stringify(value),
    TOOL_OUTPUT_PREVIEW_MAX_LENGTH,
  );

const errorMessageOf = (error: unknown) =>
  pipe(Option.fromNullable(error), Option.map(outputPreview), Option.filter(String.isNonEmpty));

const readableData = (data: unknown, { source }: ConnectorExecuteItemFields) =>
  source === "mcp" ? readableMcpData(data) : data;

const itemCountOf = (data: unknown) =>
  pipe(
    Option.liftPredicate(data, isUnknownArray),
    Option.orElse(() =>
      pipe(
        Option.liftPredicate(data, Predicate.isRecord),
        Option.map((record) => Array.filter(Object.values(record), isUnknownArray)),
        Option.filter((lists) => lists.length === 1),
        Option.flatMap(Array.head),
      ),
    ),
    Option.map((list) => list.length),
  );

const connectorCallOf = (
  { index, tool_slug, error, response }: typeof ConnectorResult.Type,
  fields: ConnectorExecuteItemFields,
) => {
  const decoded = Schema.decodeUnknownOption(ConnectorResponse)(response);
  const message = Option.orElse(errorMessageOf(error), () =>
    Option.flatMap(decoded, (called) => errorMessageOf(called.error)),
  );
  const failed =
    Option.isSome(message) || Option.exists(decoded, ({ successful }) => successful === false);
  const data = pipe(
    decoded,
    Option.flatMapNullable((called) => called.data),
    Option.orElse(() => Option.fromNullable(response)),
  );

  return {
    ...fields,
    index,
    ...Option.match(Option.fromNullable(tool_slug), {
      onNone: () => ({}),
      onSome: (slug) => ({ tool_slug: slug }),
    }),
    successful: Option.match(Option.fromNullable(fields.status), {
      onNone: () => !failed,
      onSome: (status) => status === "succeeded",
    }),
    ...Option.match(message, { onNone: () => ({}), onSome: (text) => ({ error: text }) }),
    ...Option.match(Option.flatMap(data, itemCountOf), {
      onNone: () => ({}),
      onSome: (itemCount) => ({ itemCount }),
    }),
    ...Option.match(data, {
      onNone: () => ({}),
      onSome: (value) => ({ preview: outputPreview(readableData(value, fields)) }),
    }),
    ...Option.match(webSearchResponseSources(response), {
      onNone: () => ({}),
      onSome: (citations) => ({ response: { data: { citations } } }),
    }),
  } satisfies StoredConnectorCall;
};

interface ConnectorOutputSummaryOptions {
  readonly output: unknown;
  readonly marker: StoredToolOutputMarker;
}

export const connectorOutputSummary = ({ output, marker }: ConnectorOutputSummaryOptions) =>
  pipe(
    Schema.decodeUnknownOption(ParsedJson)(output),
    Option.filter(Predicate.isRecord),
    Option.orElse(() => Option.liftPredicate(output, Predicate.isRecord)),
    Option.flatMap(Schema.decodeUnknownOption(ConnectorOutput)),
    Option.match({
      onNone: () =>
        ({ preview: outputPreview(output), ...marker }) satisfies StoredToolOutputPreview,
      onSome: ({ successful, error, data }) =>
        ({
          ...(Predicate.isBoolean(successful) ? { successful } : {}),
          ...Option.match(errorMessageOf(error), {
            onNone: () => ({}),
            onSome: (message) => ({ error: message }),
          }),
          data: {
            results: Array.filterMap(data?.results ?? [], (result) =>
              Option.map(Schema.decodeUnknownOption(ConnectorResult)(result), (call) =>
                connectorCallOf(
                  call,
                  Option.getOrElse(
                    Schema.decodeUnknownOption(ConnectorExecuteItemFields)(result),
                    (): ConnectorExecuteItemFields => ({}),
                  ),
                ),
              ),
            ),
            ...(data?.total_count === undefined ? {} : { total_count: data.total_count }),
            ...(data?.success_count === undefined ? {} : { success_count: data.success_count }),
            ...(data?.error_count === undefined ? {} : { error_count: data.error_count }),
          },
          ...marker,
        }) satisfies StoredConnectorOutput,
    }),
  );
