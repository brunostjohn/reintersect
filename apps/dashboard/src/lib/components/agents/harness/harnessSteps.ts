import type { AgentToolTiming, WebSearchSource } from "@reintersect/background-jobs/ai";
import type { HarnessStep, HarnessStepPart, HarnessToolPart } from "./types";
import { harnessToolName } from "@reintersect/database/agentTranscript";
import { parseLinkUrl } from "@reintersect/effect/links";
import { Array, Match, Option, Predicate, pipe, Record, Schema } from "effect";

interface HarnessStepOptions {
  readonly part: HarnessToolPart;
  readonly step: HarnessStep;
  readonly timing: AgentToolTiming | undefined;
}

const MCP_TOOL_NAME = /^mcp__(.+?)__(.+)$/u;

const SOURCE_DEPTH_LIMIT = 4;

const QueryInput = Schema.Struct({ query: Schema.String });

const SearchSource = Schema.Struct({ url: Schema.String, title: Schema.optional(Schema.String) });

const SubagentInput = Schema.Struct({
  description: Schema.optional(Schema.String),
  prompt: Schema.optional(Schema.String),
  subagent_type: Schema.optional(Schema.String),
  run_in_background: Schema.optional(Schema.Boolean),
});

const SubagentOutput = Schema.Struct({
  status: Schema.optional(Schema.String),
  isAsync: Schema.optional(Schema.Boolean),
  agentId: Schema.optional(Schema.String),
  content: Schema.optional(Schema.Array(Schema.Unknown)),
});

const TextBlock = Schema.Struct({ type: Schema.Literal("text"), text: Schema.String });

export const toolNameOf = (part: HarnessToolPart) =>
  Option.getOrElse(harnessToolName(part), () => "");

export const harnessStepPart = ({ part, step, timing }: HarnessStepOptions): HarnessStepPart => ({
  type: "harness-step",
  toolCallId: part.toolCallId,
  toolName: toolNameOf(part),
  state: part.state,
  step,
  ...(part.errorText === undefined ? {} : { errorText: part.errorText }),
  ...(timing === undefined ? {} : { startedAt: timing.startedAt }),
  ...(timing?.finishedAt === undefined ? {} : { finishedAt: timing.finishedAt }),
  ...(part.hasDetail === undefined ? {} : { hasDetail: part.hasDetail }),
});

const childrenOf = (value: unknown) =>
  Match.value(value).pipe(
    Match.when(Array.isArray, (items): ReadonlyArray<unknown> => items),
    Match.when(Predicate.isRecord, (record) => Record.values(record)),
    Match.orElse((): ReadonlyArray<unknown> => []),
  );

const sourcesIn = (value: unknown, depth: number): ReadonlyArray<typeof SearchSource.Type> =>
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
        ({ hostname }): WebSearchSource => ({ hostname, url, ...(title ? { title } : {}) }),
      ),
    ),
    Array.dedupeWith((left, right) => left.url === right.url),
  );

const queryOf = (value: unknown) =>
  Option.getOrUndefined(
    Option.map(Schema.decodeUnknownOption(QueryInput)(value), ({ query }) => query),
  );

export const webSearchStep = (part: HarnessToolPart): HarnessStep => ({
  kind: "webSearch",
  query: queryOf(part.input) ?? queryOf(part.output),
  sources: part.state === "output-available" ? webSearchSources(part.output) : [],
});

const subagentResult = (output: unknown) =>
  Match.value(output).pipe(
    Match.when(Predicate.isString, (text) => text),
    Match.orElse(() =>
      pipe(
        Schema.decodeUnknownOption(SubagentOutput)(output),
        Option.flatMapNullable(({ content }) => content),
        Option.orElse(() => Schema.decodeUnknownOption(Schema.Array(Schema.Unknown))(output)),
        Option.map((blocks) =>
          Array.filterMap(blocks, (block) =>
            Option.map(Schema.decodeUnknownOption(TextBlock)(block), ({ text }) => text),
          ).join("\n\n"),
        ),
        Option.filter((text) => text.trim() !== ""),
        Option.getOrUndefined,
      ),
    ),
  );

export const subagentStep = (part: HarnessToolPart): HarnessStep => {
  const input = Option.getOrUndefined(Schema.decodeUnknownOption(SubagentInput)(part.input));
  const output = Option.getOrUndefined(Schema.decodeUnknownOption(SubagentOutput)(part.output));
  const launched = output?.isAsync === true || output?.status === "async_launched";
  const result =
    part.state === "output-available" && !launched ? subagentResult(part.output) : undefined;

  return {
    kind: "subagent",
    description: input?.description,
    subagentType: input?.subagent_type,
    prompt: input?.prompt,
    result,
    background: input?.run_in_background === true || launched,
    agentId: output?.agentId,
  };
};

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

export const settledOutput = (part: HarnessToolPart) =>
  part.state === "output-available" ? Option.some(part.output) : Option.none();

export const nonBlank = (text: string | null | undefined) =>
  Predicate.isNullable(text) || text.trim() === "" ? undefined : text;

const fetchedSummary = (output: unknown) =>
  Match.value(output).pipe(
    Match.when(Predicate.isString, (text) => text),
    Match.orElse(() =>
      Option.getOrUndefined(
        Option.map(Schema.decodeUnknownOption(WebFetchOutput)(output), ({ result }) => result),
      ),
    ),
  );

export const webPageStep = (part: HarnessToolPart): HarnessStep => {
  const input = Option.getOrUndefined(Schema.decodeUnknownOption(WebFetchInput)(part.input));
  const summary = Option.getOrUndefined(Option.map(settledOutput(part), fetchedSummary));

  return {
    kind: "webPage",
    url: nonBlank(input?.url),
    prompt: nonBlank(input?.prompt),
    summary: nonBlank(summary),
  };
};

const planOf = (value: unknown) =>
  Option.map(Schema.decodeUnknownOption(PlanFields)(value), ({ plan }) => plan);

export const planStep = (part: HarnessToolPart): HarnessStep => ({
  kind: "plan",
  plan: nonBlank(
    pipe(
      planOf(part.input),
      Option.orElse(() => Option.flatMap(settledOutput(part), planOf)),
      Option.getOrUndefined,
    ),
  ),
});

export const skillStep = (part: HarnessToolPart): HarnessStep => ({
  kind: "skill",
  skill: nonBlank(
    Option.getOrUndefined(
      Option.map(Schema.decodeUnknownOption(SkillInput)(part.input), ({ skill }) => skill),
    ),
  ),
});

export const monitorStep = (part: HarnessToolPart): HarnessStep => {
  const input = Option.getOrUndefined(Schema.decodeUnknownOption(MonitorInput)(part.input));

  return {
    kind: "monitor",
    command: nonBlank(input?.command),
    url: nonBlank(input?.ws?.url),
    description: nonBlank(input?.description),
  };
};

export const toolStep = (part: HarnessToolPart): HarnessStep => {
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
