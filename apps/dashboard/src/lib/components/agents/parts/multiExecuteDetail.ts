import type { MultiExecuteRow } from "./activity";
import type { MultiExecuteScope, StoredToolOutputView } from "./types";
import { Array, Option, Schema } from "effect";
import { stepCodeBlock } from "$lib/components/agents/harness/harnessStepActivity";
import { largeOutputAsPlaintext } from "./storedToolOutput";

interface RowScopeOptions {
  readonly rows: ReadonlyArray<MultiExecuteRow>;
  readonly index: number;
  readonly toolCount: number;
}

const ConnectorResults = Schema.Struct({
  data: Schema.Struct({ results: Schema.Array(Schema.Struct({ index: Schema.Number })) }),
});

const isConnectorResults = Schema.is(ConnectorResults);

const outputBlock = (value: unknown) => Option.map(stepCodeBlock(value), largeOutputAsPlaintext);

export const multiExecuteRowScope = ({ rows, index, toolCount }: RowScopeOptions) => {
  const row = rows[index];
  const whole = index === rows.length - 1;

  if (rows.length === 1 || row === undefined || row.kind === "combined") {
    return { indices: undefined, whole };
  }
  if (row.kind === "webSearch") return { indices: new Set([row.call.index]), whole };

  const searchIndices = new Set(
    Array.filterMap(rows, (candidate) =>
      candidate.kind === "webSearch" ? Option.some(candidate.call.index) : Option.none(),
    ),
  );

  return {
    indices: new Set(Array.filter(Array.range(0, toolCount - 1), (at) => !searchIndices.has(at))),
    whole,
  };
};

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
  if (indices !== undefined && isConnectorResults(output)) {
    return outputBlock(Array.filter(output.data.results, (result) => indices.has(result.index)));
  }

  return whole ? outputBlock(output) : Option.none();
};
