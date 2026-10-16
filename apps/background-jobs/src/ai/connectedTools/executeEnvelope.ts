import type {
  ConnectorExecuteEnvelope,
  ConnectorExecuteItem,
  ConnectorExecuteResponse,
} from "@reintersect/database/agentTranscript";
import type { ExecuteItemSnapshot } from "./executeTypes";
import { untrustedContent, untrustedStructuredContent } from "@reintersect/effect/utils";
import { Array, Match, Option, Predicate, pipe, Record, String } from "effect";

const MCP_SLUG_PREFIX = "mcp_";

const MCP_SLUG_SEPARATOR = "__";

const FENCED_FIELD = "text";

const STRUCTURED_FIELD = "structuredContent";

const guessedToolkit = (slug: string) =>
  slug.startsWith(MCP_SLUG_PREFIX)
    ? Array.headNonEmpty(String.split(slug.slice(MCP_SLUG_PREFIX.length), MCP_SLUG_SEPARATOR))
    : Array.headNonEmpty(String.split(slug, "_")).toLowerCase();

export const queuedItem = (index: number, slug: string): ConnectorExecuteItem => {
  const toolkit = guessedToolkit(slug);

  return {
    index,
    tool_slug: slug,
    source: slug.startsWith(MCP_SLUG_PREFIX) ? "mcp" : "composio",
    toolkit,
    toolkitName: toolkit,
    status: "queued",
  };
};

export const failedResponse = (
  message: string,
  data: unknown = null,
): ConnectorExecuteResponse => ({
  successful: false,
  data,
  error: message,
});

export interface TimedOutResponseOptions {
  readonly readOnly: boolean;
  readonly appName: string;
}

export const timedOutResponse = ({ readOnly, appName }: TimedOutResponseOptions) =>
  failedResponse(
    readOnly
      ? "This timed out after 15 minutes."
      : `This didn't finish within 15 minutes, so it may still have gone through. Check ${appName} before trying again.`,
  );

export interface SettledItemOptions {
  readonly item: ConnectorExecuteItem;
  readonly status: ConnectorExecuteItem["status"];
  readonly response: ConnectorExecuteResponse;
}

export const settledItem = ({
  item,
  status,
  response,
}: SettledItemOptions): ConnectorExecuteItem => ({
  ...item,
  status,
  response,
  ...(response.error === null ? {} : { error: response.error }),
});

export const snapshotOf = (item: ConnectorExecuteItem): ExecuteItemSnapshot => ({
  item,
  fullOutput: Option.none(),
});

export interface EnvelopeOptions {
  readonly snapshots: ReadonlyArray<ExecuteItemSnapshot>;
  readonly final: boolean;
}

export const envelopeOf = ({ snapshots, final }: EnvelopeOptions): ConnectorExecuteEnvelope => {
  const results = Array.map(snapshots, ({ item }) => item);
  const fullOutputs = Record.fromEntries(
    Array.filterMap(snapshots, ({ item, fullOutput }) =>
      Option.flatMap(Option.fromNullable(item.truncated?.fullOutputId), (fullOutputId) =>
        Option.map(fullOutput, (output) => [fullOutputId, output] as const),
      ),
    ),
  );

  return {
    successful:
      Array.isNonEmptyReadonlyArray(results) &&
      Array.every(results, ({ status }) => status === "succeeded"),
    error: null,
    logId: null,
    data: { results },
    ...(final && !Record.isEmptyRecord(fullOutputs) ? { fullOutputs } : {}),
  };
};

export const rejectedEnvelope = (message: string): ConnectorExecuteEnvelope => ({
  successful: false,
  error: message,
  logId: null,
  data: { results: [] },
});

const fencedData = (data: Record.ReadonlyRecord<string, unknown>, source: string) =>
  Record.filterMap(data, (value, key) =>
    Match.value(key).pipe(
      Match.when(FENCED_FIELD, () =>
        Option.some(Predicate.isString(value) ? untrustedContent({ source, text: value }) : value),
      ),
      Match.when(STRUCTURED_FIELD, () =>
        Predicate.isString(value)
          ? Option.some(untrustedContent({ source, text: value }))
          : untrustedStructuredContent({ source, text: data[FENCED_FIELD], structured: value }),
      ),
      Match.orElse(() => Option.some(value)),
    ),
  );

const fencedItem = (item: ConnectorExecuteItem) =>
  pipe(
    Option.fromNullable(item.response),
    Option.filter(() => item.source === "mcp"),
    Option.flatMap((response) =>
      Option.map(Option.liftPredicate(response.data, Predicate.isRecord), (data) => ({
        ...item,
        response: {
          ...response,
          data: fencedData(data, item.connector?.name ?? item.toolkitName),
        },
      })),
    ),
    Option.getOrElse(() => item),
  );

const modelTruncation = (item: ConnectorExecuteItem) =>
  Option.match(Option.fromNullable(item.truncated), {
    onNone: () => item,
    onSome: ({ originalChars }) => ({ ...item, truncated: { originalChars } }),
  });

export const executeModelEnvelope = ({
  fullOutputs: _fullOutputs,
  ...envelope
}: ConnectorExecuteEnvelope) => ({
  ...envelope,
  data: {
    results: Array.map(envelope.data.results, (item) => fencedItem(modelTruncation(item))),
  },
});
