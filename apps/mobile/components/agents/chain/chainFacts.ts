import { Array, Option, pipe, Schema } from "effect";

export interface ToolCallCount {
  readonly slug: string;
  readonly count: number;
}

export interface ChainFacts {
  readonly toolCalls: readonly ToolCallCount[];
  readonly connectedSlugs: readonly string[];
  readonly questionCount: number;
  readonly subagentCount: number;
  readonly webSearchCount: number;
}

export interface ChainRecord extends ChainFacts {
  readonly durationMs?: number;
  readonly startedAt?: number;
  readonly chainOrdinal?: number;
}

export const NO_CHAIN_FACTS: ChainFacts = {
  toolCalls: [],
  connectedSlugs: [],
  questionCount: 0,
  subagentCount: 0,
  webSearchCount: 0,
};

const ZERO = () => 0;

const PersistedChainSummary = Schema.Struct({
  toolCalls: Schema.optionalWith(
    Schema.Array(Schema.Struct({ slug: Schema.String, count: Schema.Number })),
    { default: () => [] },
  ),
  connectedSlugs: Schema.optionalWith(Schema.Array(Schema.String), { default: () => [] }),
  questionCount: Schema.optionalWith(Schema.Number, { default: ZERO }),
  subagentCount: Schema.optionalWith(Schema.Number, { default: ZERO }),
  webSearchCount: Schema.optionalWith(Schema.Number, { default: ZERO }),
  durationMs: Schema.optional(Schema.Number),
  startedAt: Schema.optional(Schema.Number),
  chainOrdinal: Schema.optional(Schema.Number),
});

export const decodeChainRecord = Schema.decodeUnknownOption(PersistedChainSummary);

const ExecutePart = Schema.Struct({
  type: Schema.Literal("tool-ExecuteConnectorTools"),
  state: Schema.String,
  input: Schema.optional(
    Schema.Struct({
      tools: Schema.optional(
        Schema.Array(
          Schema.NullishOr(
            Schema.Struct({ tool_slug: Schema.optional(Schema.NullishOr(Schema.String)) }),
          ),
        ),
      ),
    }),
  ),
});

const ConnectedPart = Schema.Struct({
  type: Schema.Literal("tool-createConnection"),
  state: Schema.Literal("output-available"),
  output: Schema.Struct({ outcome: Schema.Literal("connected"), toolkitSlug: Schema.String }),
});

const AnsweredPart = Schema.Struct({
  type: Schema.Literal("tool-multiChoice"),
  state: Schema.Literal("output-available"),
  output: Schema.Struct({ answers: Schema.Array(Schema.Unknown) }),
});

const TypedPart = Schema.Struct({ type: Schema.String });

const SUBAGENT_PART_TYPES: ReadonlySet<string> = new Set(["tool-Agent", "tool-Task"]);

const WEB_SEARCH_PART_TYPE = "tool-webSearch";

const toolSlugsOf = (part: unknown) =>
  pipe(
    Schema.decodeUnknownOption(ExecutePart)(part),
    Option.filter(({ state }) => state !== "input-streaming"),
    Option.map(({ input }) =>
      Array.filterMap(input?.tools ?? [], (tool) => Option.fromNullable(tool?.tool_slug)),
    ),
    Option.getOrElse((): string[] => []),
  );

const countSlugs = (slugs: readonly string[]) =>
  Array.map(Array.dedupe(slugs), (slug) => ({
    slug,
    count: Array.filter(slugs, (called) => called === slug).length,
  }));

export const liveChainFacts = (parts: readonly unknown[]): ChainFacts => {
  const types = Array.filterMap(parts, (part) =>
    Option.map(Schema.decodeUnknownOption(TypedPart)(part), ({ type }) => type),
  );

  return {
    toolCalls: countSlugs(Array.flatMap(parts, toolSlugsOf)),
    connectedSlugs: Array.dedupe(
      Array.filterMap(parts, (part) =>
        Option.map(
          Schema.decodeUnknownOption(ConnectedPart)(part),
          ({ output }) => output.toolkitSlug,
        ),
      ),
    ),
    questionCount: Array.reduce(parts, 0, (total, part) =>
      Option.match(Schema.decodeUnknownOption(AnsweredPart)(part), {
        onNone: () => total,
        onSome: ({ output }) => total + output.answers.length,
      }),
    ),
    subagentCount: Array.filter(types, (type) => SUBAGENT_PART_TYPES.has(type)).length,
    webSearchCount: Array.filter(types, (type) => type === WEB_SEARCH_PART_TYPE).length,
  };
};

export const mergeChainFacts = (left: ChainFacts, right: ChainFacts): ChainFacts => ({
  toolCalls: countSlugs([...toolSlugList(left), ...toolSlugList(right)]),
  connectedSlugs: Array.dedupe([...left.connectedSlugs, ...right.connectedSlugs]),
  questionCount: left.questionCount + right.questionCount,
  subagentCount: left.subagentCount + right.subagentCount,
  webSearchCount: left.webSearchCount + right.webSearchCount,
});

export const toolSlugList = ({ toolCalls }: Pick<ChainFacts, "toolCalls">) =>
  Array.flatMap(toolCalls, ({ slug, count }) => Array.replicate(slug, count));

const TimedMessage = Schema.Struct({
  metadata: Schema.Struct({ timing: Schema.Struct({ startedAt: Schema.Number }) }),
});

const startedAtOf = (message: unknown) =>
  Option.map(
    Schema.decodeUnknownOption(TimedMessage)(message),
    ({ metadata }) => metadata.timing.startedAt,
  );

export const turnStartedAt = (stored: unknown, live: unknown) =>
  Option.getOrUndefined(Option.orElse(startedAtOf(stored), () => startedAtOf(live)));
