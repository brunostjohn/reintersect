import { Array, Match, Option, Order, Ordering } from "effect";

const AREAS = [
  {
    id: "router",
    name: "router",
    title: "Check the router",
    file: "src/routes/agent/+page.ts",
    symbol: "loadAgentView",
  },
  {
    id: "store",
    name: "store",
    title: "Check the transcript store",
    file: "src/lib/agent/transcriptStore.svelte.ts",
    symbol: "TranscriptStore",
  },
  {
    id: "api-client",
    name: "API client",
    title: "Check the API client",
    file: "src/lib/api/agentStream.ts",
    symbol: "readReplyStream",
  },
  {
    id: "cache",
    name: "cache",
    title: "Check the part cache",
    file: "src/lib/agent/partCache.ts",
    symbol: "PartCache",
  },
  {
    id: "ui-bindings",
    name: "UI bindings",
    title: "Check the UI bindings",
    file: "src/lib/agent/AgentTranscript.svelte",
    symbol: "AgentTranscript",
  },
  {
    id: "tests",
    name: "tests",
    title: "Run the transcript tests",
    file: "src/lib/agent/transcriptStore.test.ts",
    symbol: "appendDelta",
  },
] as const;

const HEADING_VERBS = ["Checking", "Tracing", "Reading", "Profiling", "Comparing"] as const;

const OBSERVATIONS = [
  "rebuilds its derived state on every delta, so each streamed chunk walks the whole transcript again instead of only the tail.",
  "re-renders every keyed row when only the last part changed, which lines up with the frame drops on long turns.",
  "fires its subscription twice per step, once for the part and once for the settled message, so layout runs twice.",
  "gets slower as the number of parts grows rather than their size, which matches the slowdown on long turns only.",
] as const;

const PHASE_WRAP_UPS = [
  "Found the issue in the router; checking the store next.",
  "The store was holding stale snapshots; moving on to the API client.",
  "The API client batches correctly; checking the cache layer next.",
  "The cache evicts settled steps too eagerly; wiring the fix into the UI bindings.",
] as const;

const EMOJI_QUERIES = ["ship", "bug", "eyes", "done", "wip"] as const;

const STEPS_PER_PHASE = 8;

export const LONG_CODING_TURN_STEPS = Array.makeBy(40, (index) => {
  const step = index + 1;
  const phase = Math.floor(index / STEPS_PER_PHASE);
  const area = AREAS[phase];
  const next = AREAS[phase + 1];
  const call = Match.value(index % 3).pipe(
    Match.when(0, () => ({
      toolName: "SetTodos",
      input: {
        todos: AREAS.map(({ id, title }, position) => ({
          id: `check-${id}`,
          title,
          status: Ordering.match(Order.number(position, phase), {
            onLessThan: () => "completed",
            onEqual: () => "in_progress",
            onGreaterThan: () => "pending",
          }),
        })),
      },
    })),
    Match.when(1, () => ({
      toolName: "ReportProgress",
      input: {
        update: `Checked module ${step} in the ${area.name}; ${area.symbol} is still the main suspect.`,
      },
    })),
    Match.orElse(() => ({
      toolName: "ListEmojis",
      input: { query: EMOJI_QUERIES[Math.floor(index / 3) % EMOJI_QUERIES.length] },
    })),
  );

  return {
    step,
    reasoning: `**${HEADING_VERBS[index % HEADING_VERBS.length]} module ${step}**\n\nOpened ${area.file} and followed ${area.symbol} through ${2 + (step % 5)} call sites. In the ${area.name}, ${area.symbol} ${OBSERVATIONS[index % OBSERVATIONS.length]} I will confirm it against ${next.file} next.`,
    wrapUp: Array.get(PHASE_WRAP_UPS, phase).pipe(
      Option.filter(() => step % STEPS_PER_PHASE === 0),
    ),
    ...call,
  };
});

export const LONG_CODING_TURN_ANSWER = [
  "## Why the agent view slows down on long turns",
  "",
  "Long turns got slower with every step because four layers each redid work in proportion to the whole transcript instead of the newest part. None of them was expensive alone; together they made every streamed chunk cost more than the one before it.",
  "",
  "- **Router:** `loadAgentView` reran on every step boundary because it read the live message id.",
  "- **Store:** `TranscriptStore` rebuilt the full part list on each delta instead of appending to the tail.",
  "- **Cache:** `PartCache` keyed entries by step index, so starting a step evicted every settled one.",
  "- **UI bindings:** `AgentTranscript` keyed rows by position, which remounted them on every insert.",
  "",
  "| Module | Work per delta before | Work per delta after |",
  "| --- | --- | --- |",
  "| Router | One loader run | None |",
  "| Store | Full rebuild | Tail append |",
  "| API client | One parse | One parse |",
  "| Cache | Every step evicted | Settled steps kept |",
  "| UI bindings | Every row remounted | Last row only |",
  "",
  "The store change carries most of the win. Settled steps are frozen once, and deltas only touch the tail:",
  "",
  "```ts",
  "interface TranscriptPart {",
  "  readonly id: string;",
  "  readonly text: string;",
  "}",
  "",
  "interface TranscriptState {",
  "  readonly settled: ReadonlyArray<TranscriptPart>;",
  "  readonly tail: ReadonlyArray<TranscriptPart>;",
  "}",
  "",
  "interface Delta {",
  "  readonly partId: string;",
  "  readonly text: string;",
  "}",
  "",
  "export const appendDelta = (state: TranscriptState, delta: Delta): TranscriptState => {",
  "  const last = state.tail.at(-1);",
  "",
  "  if (last?.id !== delta.partId) {",
  "    return { ...state, tail: [...state.tail, { id: delta.partId, text: delta.text }] };",
  "  }",
  "",
  "  return {",
  "    settled: state.settled,",
  "    tail: [...state.tail.slice(0, -1), { id: last.id, text: last.text + delta.text }],",
  "  };",
  "};",
  "",
  "export const settleStep = (state: TranscriptState): TranscriptState => ({",
  "  settled: [...state.settled, ...state.tail],",
  "  tail: [],",
  "});",
  "```",
  "",
  "To reproduce the numbers locally:",
  "",
  "```bash",
  "cd apps/dashboard",
  "pnpm exec vitest run src/lib/agent/transcriptStore.test.ts",
  "pnpm exec vitest bench src/lib/agent/transcriptStore.bench.ts",
  "pnpm exec svelte-check --threshold error",
  "git diff --stat",
  "```",
  "",
  "With all four fixes in place, a forty step turn streams at a steady frame rate and the last chunk costs the same as the first.",
].join("\n");
