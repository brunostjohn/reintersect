import type {
  ConnectorExecuteItem,
  ConnectorExecuteResponse,
  ConnectorExecuteTruncation,
  ConnectorToolSource,
} from "@reintersect/database/agentTranscript";
import type { ExecuteItemSnapshot } from "./executeTypes";
import { mirrorsStructuredContent } from "@reintersect/effect/utils";
import { Array, Match, Option, Predicate, pipe, Record, Schema } from "effect";
import { WebSearchResponseSchema } from "#exports/ai/webSearch";

export const ITEM_OUTPUT_MAX_CHARS = 32_000;

const SHAPE_MAX_DEPTH = 3;

const SHAPE_MAX_KEYS = 40;

const TRUNCATION_NOTE =
  "The output was too large to return in full. This is its structure and its beginning; the member can see all of it. Ask for less (filters, limits or fields) to see the rest.";

const McpItemData = Schema.Struct({
  text: Schema.String,
  structuredContent: Schema.optional(Schema.Unknown),
});

const isUnknownArray = Schema.is(Schema.Array(Schema.Unknown));

const shapeOf = (value: unknown, depth: number): unknown =>
  Match.value(value).pipe(
    Match.when(Predicate.isString, (text) => `string(${text.length})`),
    Match.when(Predicate.isNumber, () => "number"),
    Match.when(Predicate.isBoolean, () => "boolean"),
    Match.when(Predicate.isNullable, () => "null"),
    Match.when(isUnknownArray, (list) =>
      depth === 0 || !Array.isNonEmptyReadonlyArray(list)
        ? `array(${list.length})`
        : { array: list.length, item: shapeOf(Array.headNonEmpty(list), depth - 1) },
    ),
    Match.when(Predicate.isRecord, (record) =>
      depth === 0
        ? `object(${Record.size(record)} keys)`
        : Record.fromEntries(
            Array.map(Array.take(Record.toEntries(record), SHAPE_MAX_KEYS), ([key, field]) => [
              key,
              shapeOf(field, depth - 1),
            ]),
          ),
    ),
    Match.orElse(() => typeof value),
  );

const citationsOf = (data: unknown) =>
  Option.match(Schema.decodeUnknownOption(WebSearchResponseSchema)({ data }), {
    onNone: () => ({}),
    onSome: ({ data: { sources } }) => ({ citations: sources }),
  });

const previewOf = (data: unknown, json: string) =>
  pipe(
    Option.liftPredicate(data, Predicate.isRecord),
    Option.flatMap(({ text }) => Option.liftPredicate(text, Predicate.isString)),
    Option.getOrElse(() => json),
  );

interface McpBeginningOptions {
  readonly data: unknown;
  readonly json: string;
  readonly budget: number;
}

const mcpBeginning = ({ data, json, budget }: McpBeginningOptions) => {
  const { text, structuredContent } = Option.getOrElse(
    Schema.decodeUnknownOption(McpItemData)(data),
    () => ({ text: json, structuredContent: undefined }),
  );

  return Option.match(
    Option.filter(
      Option.fromNullable(structuredContent),
      (structured) => !mirrorsStructuredContent({ text, structured }),
    ),
    {
      onNone: () => ({ text: text.slice(0, budget) }),
      onSome: (structured) => {
        const structuredJson = JSON.stringify(structured);
        const textChars = Math.min(
          text.length,
          Math.max(Math.ceil(budget / 2), budget - structuredJson.length),
        );
        const structuredChars = budget - textChars;

        return {
          text: text.slice(0, textChars),
          structuredContent:
            structuredJson.length <= structuredChars
              ? structured
              : structuredJson.slice(0, structuredChars),
        };
      },
    },
  );
};

export interface TruncateItemOutputOptions {
  readonly toolCallId: string;
  readonly index: number;
  readonly source: ConnectorToolSource;
  readonly response: ConnectorExecuteResponse;
}

export interface TruncatedItemOutput {
  readonly response: ConnectorExecuteResponse;
  readonly truncated: Option.Option<ConnectorExecuteTruncation>;
  readonly fullOutput: Option.Option<unknown>;
}

export const truncateItemOutput = ({
  toolCallId,
  index,
  source,
  response,
}: TruncateItemOutputOptions): TruncatedItemOutput => {
  const json = JSON.stringify(response.data) ?? "null";

  if (json.length <= ITEM_OUTPUT_MAX_CHARS) {
    return { response, truncated: Option.none(), fullOutput: Option.none() };
  }

  const summary = {
    truncated: true,
    originalChars: json.length,
    note: TRUNCATION_NOTE,
    shape: shapeOf(response.data, SHAPE_MAX_DEPTH),
    ...citationsOf(response.data),
  };
  const budget = Math.max(0, ITEM_OUTPUT_MAX_CHARS - JSON.stringify(summary).length);
  const beginning =
    source === "mcp"
      ? mcpBeginning({ data: response.data, json, budget })
      : { preview: previewOf(response.data, json).slice(0, budget) };

  return {
    response: { ...response, data: { ...summary, ...beginning } },
    truncated: Option.some({ fullOutputId: `${toolCallId}:${index}`, originalChars: json.length }),
    fullOutput: Option.some(response.data),
  };
};

export interface CappedSnapshotOptions {
  readonly toolCallId: string;
  readonly item: ConnectorExecuteItem;
}

export const cappedSnapshot = ({ toolCallId, item }: CappedSnapshotOptions): ExecuteItemSnapshot =>
  Option.match(Option.fromNullable(item.response), {
    onNone: () => ({ item, fullOutput: Option.none() }),
    onSome: (response) => {
      const capped = truncateItemOutput({
        toolCallId,
        index: item.index,
        source: item.source,
        response,
      });

      return {
        item: {
          ...item,
          response: capped.response,
          ...Option.match(capped.truncated, {
            onNone: () => ({}),
            onSome: (truncated) => ({ truncated }),
          }),
        },
        fullOutput: capped.fullOutput,
      };
    },
  });
