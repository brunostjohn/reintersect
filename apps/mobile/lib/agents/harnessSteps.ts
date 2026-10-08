import type {
  HarnessStep,
  HarnessStepPart,
  HarnessToolSource,
  HarnessWebSearchSource,
} from "./types";
import { harnessToolName } from "@reintersect/database/agentTranscript";
import { parseLinkUrl } from "@reintersect/effect/links";
import { Array, Option, Predicate, pipe, Record, Schema } from "effect";

const MCP_TOOL_NAME = /^mcp__(.+?)__(.+)$/u;

const SOURCE_DEPTH_LIMIT = 4;

const QueryInput = Schema.Struct({ query: Schema.String });

const SearchSource = Schema.Struct({ url: Schema.String, title: Schema.optional(Schema.String) });

const SubagentInput = Schema.Struct({
  description: Schema.optional(Schema.String),
  prompt: Schema.optional(Schema.String),
  run_in_background: Schema.optional(Schema.Boolean),
});

const SubagentOutput = Schema.Struct({
  status: Schema.optional(Schema.String),
  isAsync: Schema.optional(Schema.Boolean),
  content: Schema.optional(Schema.Array(Schema.Unknown)),
});

const TextBlock = Schema.Struct({ type: Schema.Literal("text"), text: Schema.String });

const WebFetchInput = Schema.Struct({
  url: Schema.optional(Schema.String),
  prompt: Schema.optional(Schema.String),
});

const WebFetchOutput = Schema.Struct({ result: Schema.String });

const PlanFields = Schema.Struct({ plan: Schema.String });

const SkillInput = Schema.Struct({ skill: Schema.String });

const MonitorInput = Schema.Struct({
  description: Schema.optional(Schema.String),
  command: Schema.optional(Schema.String),
  ws: Schema.optional(Schema.Struct({ url: Schema.String })),
});

export const toolNameOf = (part: HarnessToolSource) =>
  Option.getOrElse(harnessToolName(part), () => "");

export const nonBlank = (text: string | null | undefined) =>
  Predicate.isNullable(text) || text.trim() === "" ? undefined : text;

export const settledOutput = (part: HarnessToolSource) =>
  part.state === "output-available" ? Option.some(part.output) : Option.none();

export const decodedOf = <A, I>(schema: Schema.Schema<A, I>, value: unknown) =>
  Option.getOrUndefined(Schema.decodeUnknownOption(schema)(value));

export const harnessStepPart = (part: HarnessToolSource, step: HarnessStep): HarnessStepPart => ({
  type: "harness-step",
  toolCallId: part.toolCallId,
  toolName: toolNameOf(part),
  state: part.state,
  step,
  ...(part.errorText === undefined ? {} : { errorText: part.errorText }),
});

const childrenOf = (value: unknown): readonly unknown[] => {
  if (Array.isArray(value)) return value;

  return Predicate.isRecord(value) ? Record.values(value) : [];
};

const sourcesIn = (value: unknown, depth: number): readonly (typeof SearchSource.Type)[] =>
  Option.match(Schema.decodeUnknownOption(SearchSource)(value), {
    onSome: (source) => [source],
    onNone: () =>
      depth >= SOURCE_DEPTH_LIMIT
        ? []
        : Array.flatMap(childrenOf(value), (child) => sourcesIn(child, depth + 1)),
  });

const webSearchSources = (output: unknown) =>
  pipe(
    sourcesIn(output, 0),
    Array.filterMap(({ url, title }) =>
      Option.map(
        parseLinkUrl(url),
        ({ hostname }): HarnessWebSearchSource => ({ hostname, url, ...(title ? { title } : {}) }),
      ),
    ),
    Array.dedupeWith((left, right) => left.url === right.url),
  );

const queryOf = (value: unknown) => decodedOf(QueryInput, value)?.query;

export const webSearchStep = (part: HarnessToolSource): HarnessStep => ({
  kind: "webSearch",
  query: queryOf(part.input) ?? queryOf(part.output),
  sources: part.state === "output-available" ? webSearchSources(part.output) : [],
});

const textBlocks = (blocks: readonly unknown[]) =>
  Array.join(
    Array.filterMap(blocks, (block) =>
      Option.map(Schema.decodeUnknownOption(TextBlock)(block), ({ text }) => text),
    ),
    "\n\n",
  );

const subagentResult = (output: unknown) => {
  if (Predicate.isString(output)) return output;

  const blocks =
    decodedOf(SubagentOutput, output)?.content ?? decodedOf(Schema.Array(Schema.Unknown), output);

  return nonBlank(blocks === undefined ? undefined : textBlocks(blocks));
};

export const subagentStep = (part: HarnessToolSource): HarnessStep => {
  const input = decodedOf(SubagentInput, part.input);
  const output = decodedOf(SubagentOutput, part.output);
  const launched = output?.isAsync === true || output?.status === "async_launched";

  return {
    kind: "subagent",
    description: input?.description,
    prompt: input?.prompt,
    result:
      part.state === "output-available" && !launched ? subagentResult(part.output) : undefined,
    background: input?.run_in_background === true || launched,
  };
};

const fetchedSummary = (output: unknown) =>
  Predicate.isString(output) ? output : decodedOf(WebFetchOutput, output)?.result;

export const webPageStep = (part: HarnessToolSource): HarnessStep => {
  const input = decodedOf(WebFetchInput, part.input);

  return {
    kind: "webPage",
    url: nonBlank(input?.url),
    prompt: nonBlank(input?.prompt),
    summary: nonBlank(Option.getOrUndefined(Option.map(settledOutput(part), fetchedSummary))),
  };
};

const planOf = (value: unknown) => decodedOf(PlanFields, value)?.plan;

export const planStep = (part: HarnessToolSource): HarnessStep => ({
  kind: "plan",
  plan: nonBlank(
    planOf(part.input) ?? Option.getOrUndefined(Option.map(settledOutput(part), planOf)),
  ),
});

export const skillStep = (part: HarnessToolSource): HarnessStep => ({
  kind: "skill",
  skill: nonBlank(decodedOf(SkillInput, part.input)?.skill),
});

export const monitorStep = (part: HarnessToolSource): HarnessStep => {
  const input = decodedOf(MonitorInput, part.input);

  return {
    kind: "monitor",
    command: nonBlank(input?.command),
    url: nonBlank(input?.ws?.url),
    description: nonBlank(input?.description),
  };
};

export const toolStep = (part: HarnessToolSource): HarnessStep => {
  const name = toolNameOf(part);
  const [, server, tool] = MCP_TOOL_NAME.exec(name) ?? [];

  return {
    kind: "tool",
    name: tool ?? name,
    ...(server === undefined ? {} : { server }),
    input: part.input ?? part.rawInput,
    output: part.state === "output-available" ? part.output : undefined,
  };
};
