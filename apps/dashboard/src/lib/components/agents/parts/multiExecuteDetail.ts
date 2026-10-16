import type { MultiExecuteScope, StoredToolOutputView } from "./types";
import { ConnectorExecuteOutput, readableMcpData } from "@reintersect/database/agentTranscript";
import { Array, Option, pipe, Record, Schema } from "effect";
import { stepCodeBlock } from "$lib/components/agents/harness/harnessStepActivity";
import { largeOutputAsPlaintext } from "./storedToolOutput";

const ConnectorResults = Schema.Struct({
  data: Schema.Struct({ results: Schema.Array(Schema.Struct({ index: Schema.Number })) }),
});

const McpResult = Schema.Struct({
  source: Schema.Literal("mcp"),
  response: Schema.Struct({ data: Schema.Unknown }),
});

const isConnectorResults = Schema.is(ConnectorResults);

const isMcpResult = Schema.is(McpResult);

const FullOutputs = ConnectorExecuteOutput.pipe(Schema.pick("fullOutputs"));

const outputBlock = (value: unknown) => Option.map(stepCodeBlock(value), largeOutputAsPlaintext);

const readableResult = <A>(result: A) =>
  isMcpResult(result)
    ? { ...result, response: { ...result.response, data: readableMcpData(result.response.data) } }
    : result;

const readableOutput = (output: unknown) =>
  isConnectorResults(output)
    ? {
        ...output,
        data: { ...output.data, results: Array.map(output.data.results, readableResult) },
      }
    : output;

export const scopedStoredOutput = (
  view: StoredToolOutputView,
  { indices, whole }: MultiExecuteScope,
): Option.Option<StoredToolOutputView> => {
  if (view.kind === "preview") return whole ? Option.some(view) : Option.none();

  return Option.some({
    kind: "connector",
    error: whole ? view.error : undefined,
    calls:
      indices === undefined
        ? view.calls
        : Array.filter(view.calls, (call) => indices.has(call.index)),
  });
};

export const scopedFullOutput = (output: unknown, { indices, whole }: MultiExecuteScope) => {
  const readable = readableOutput(output);

  if (indices !== undefined && isConnectorResults(readable)) {
    return outputBlock(Array.filter(readable.data.results, (result) => indices.has(result.index)));
  }

  return whole ? outputBlock(readable) : Option.none();
};

export const truncatedOutputBlock = (output: unknown, fullOutputId: string) =>
  pipe(
    Schema.decodeUnknownOption(FullOutputs)(output),
    Option.flatMapNullable(({ fullOutputs }) => fullOutputs),
    Option.flatMap((fullOutputs) => Record.get(fullOutputs, fullOutputId)),
    Option.flatMap(outputBlock),
  );
