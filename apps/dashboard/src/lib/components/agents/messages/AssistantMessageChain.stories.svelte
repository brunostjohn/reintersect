<script module lang="ts">
  import type { AgentMessageTiming } from "@reintersect/background-jobs/ai";
  import type { ChainPart, IndexedChainPart } from "$lib/components/agents/parts/types";
  import type { AssistantChainSegment } from "./messageSegments";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { DEFAULT_WORKING_LINE } from "$lib/components/agents/workingLines";
  import AssistantMessageChain from "./AssistantMessageChain.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Chain of thought",
    parameters: { layout: "fullscreen" },
  });

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });

  const REASONING_BODY = `The terminal renders three stacked backgrounds and only one of them is
mine to set. The bundled stylesheet paints \`.xterm-viewport\` black, the viewport writes
\`theme.background\` inline onto the scrollable element, and the host div inherits whatever card it
lands in.

So the fix is not one value. It is three:

1. Make the vendored viewport transparent.
2. Override the inline background with an author-important rule.
3. Keep a real \`theme.background\` anyway, because selection blending needs it.

That last one is counterintuitive enough that I want to write it down before I forget it.`;

  const part = (type: string, state: string, input?: unknown, output?: unknown) =>
    ({
      type,
      state,
      toolCallId: `${type}-${state}-${Math.random().toString(36).slice(2, 8)}`,
      input,
      output,
    }) as unknown as ChainPart;

  const reasoning = (text: string, state: "streaming" | "done" = "done") =>
    ({ type: "reasoning", state, text }) as unknown as ChainPart;

  const TODOS = [
    { id: "a", title: "Neutralise the vendored viewport", status: "completed" as const },
    {
      id: "b",
      title: "Resolve the theme from tokens",
      activeForm: "Resolving the theme from tokens",
      status: "in_progress" as const,
    },
    { id: "c", title: "Restyle the scrollbar slider", status: "pending" as const },
  ];

  const indexed = (parts: ReadonlyArray<ChainPart>): IndexedChainPart[] =>
    parts.map((entry, partIndex) => ({ part: entry, partIndex }));

  const STEP_MS = [4200, 3100, 2600, 2100, 1900, 1500];

  const timingFor = (count: number): AgentMessageTiming => {
    const startedAt = Date.now() - 20_000;
    const steps = Array.from({ length: count }, (_, index) => {
      const stepStart = startedAt + index * 200;

      return { startedAt: stepStart, finishedAt: stepStart + (STEP_MS[index] ?? 1800) };
    });

    return { startedAt, finishedAt: steps.at(-1)?.finishedAt, steps };
  };

  const segment = (parts: ReadonlyArray<ChainPart>, complete: boolean): AssistantChainSegment => ({
    key: "chain",
    type: "chain",
    complete,
    parts: indexed(parts),
    startedAt: Date.now() - 20_000,
    firstStepIndex: 0,
    lastStepIndex: Math.max(0, parts.length - 1),
  });

  interface Block {
    title: string;
    note: string;
    parts: ReadonlyArray<ChainPart>;
    active?: boolean;
  }

  const REASONING_BLOCKS: Block[] = [
    {
      title: "Reasoning, with a body",
      note: "One Codex summary is still a group row: the heading titles it, and every sentence of the body takes its own dot.",
      parts: [reasoning(`**Reading the terminal surface**\n\n${REASONING_BODY}`)],
    },
    {
      title: "Reasoning, heading only",
      note: "A summary that never grew a body opens to its heading sentence alone.",
      parts: [reasoning("**Checking the token ramp**")],
    },
    {
      title: "Reasoning, one-liners grouped",
      note: "Adjacent heading-only summaries fold into one row titled by the latest. Expand for all of them.",
      parts: [
        reasoning("**Scoping the change**"),
        reasoning("**Checking the token ramp**"),
        reasoning("**Confirming the override order**"),
      ],
    },
    {
      title: "Reasoning, one-liners streaming",
      note: "The tail is still arriving, so the title cascades as each heading lands and the row never reads a duration.",
      parts: [
        reasoning("**Scoping the change**"),
        reasoning("**Checking the token ramp**"),
        reasoning("**Confirming the override", "streaming"),
      ],
      active: true,
    },
    {
      title: "Reasoning, Codex summaries with bodies",
      note: "Two adjacent summaries, each with a body: one row, and a dot per sentence across both of them.",
      parts: [
        reasoning(
          "**Scoping the change**\n\nThe rail draws one row per summary today. A run of them should read as one thought.",
        ),
        reasoning(`**Reading the terminal surface**\n\n${REASONING_BODY}`),
      ],
    },
    {
      title: "Reasoning, streaming",
      note: "Mid-thought: the chain is open and the step shimmers.",
      parts: [
        reasoning(`**Weighing the reflow cost**\n\n${REASONING_BODY.slice(0, 240)}`, "streaming"),
      ],
      active: true,
    },
    {
      title: "Reasoning, long heading",
      note: "A heading that outruns one line, where truncation meets the rail.",
      parts: [
        reasoning(
          "**Deciding whether the scrollbar slider should be styled through the overview ruler width option or through author-important CSS overrides**\n\nBoth reach the same pixels.",
        ),
      ],
    },
    {
      title: "Reasoning, plain prose, settled",
      note: "Claude's summarized thinking has no heading, so the settled row reads the time it took.",
      parts: [
        {
          ...reasoning(REASONING_BODY),
          startedAt: Date.now() - 44_000,
          finishedAt: Date.now() - 20_000,
        } as ChainPart,
      ],
    },
    {
      title: "Reasoning, plain prose, streaming",
      note: "The same row mid-thought: the label counts up beside the shimmer.",
      parts: [
        {
          ...reasoning(REASONING_BODY.slice(0, 240), "streaming"),
          startedAt: Date.now() - 12_000,
        } as ChainPart,
      ],
      active: true,
    },
  ];

  const TODO_BLOCKS: Block[] = [
    {
      title: "Todos, updated",
      note: "SetTodos and TodoWrite settle with a completed count.",
      parts: [part("tool-SetTodos", "output-available", { todos: TODOS })],
    },
    {
      title: "Todos, in flight",
      note: "While streaming, the active todo's activeForm becomes the label.",
      parts: [part("tool-SetTodos", "input-available", { todos: TODOS })],
      active: true,
    },
    {
      title: "Todos, cleared and failed",
      note: "An empty list reads as cleared; the error state states the failure.",
      parts: [
        part("tool-SetTodos", "output-available", { todos: [] }),
        part("tool-SetTodos", "output-error", { todos: TODOS }),
      ],
    },
    {
      title: "Todos, single-item verbs",
      note: "Add, check off, and the three status verbs, each carrying progress.",
      parts: [
        part("tool-AddTodo", "output-available", { title: "Restyle the scrollbar slider" }),
        part("tool-MarkTodoDone", "output-available", { id: "a" }, { todos: TODOS }),
        part(
          "tool-UpdateTodoStatus",
          "output-available",
          { id: "b", status: "in_progress" },
          { todos: TODOS },
        ),
        part(
          "tool-UpdateTodoStatus",
          "output-available",
          { id: "c", status: "pending" },
          { todos: TODOS },
        ),
      ],
    },
  ];

  const TOOL_BLOCKS: Block[] = [
    {
      title: "Tool search",
      note: "Searching the catalogue for a capability, settled and failed.",
      parts: [
        part("tool-COMPOSIO_SEARCH_TOOLS", "output-available", {
          queries: [{ use_case: "post a message to a channel" }],
        }),
        part("tool-COMPOSIO_SEARCH_TOOLS", "output-available", {
          queries: [{ use_case: "a" }, { use_case: "b" }],
        }),
        part("tool-COMPOSIO_SEARCH_TOOLS", "output-error", { queries: [] }),
      ],
    },
    {
      title: "Workbench",
      note: "With a thought, without one, and declined.",
      parts: [
        part("tool-COMPOSIO_REMOTE_WORKBENCH", "output-available", {
          thought: "Reconcile the two exports before writing",
        }),
        part("tool-COMPOSIO_REMOTE_WORKBENCH", "output-available", {}),
        part("tool-COMPOSIO_REMOTE_WORKBENCH", "output-denied", {}),
      ],
    },
    {
      title: "Connection",
      note: "createConnection resolves its toolkit logo and name asynchronously.",
      parts: [
        part(
          "tool-createConnection",
          "output-available",
          { toolkitSlug: "github" },
          { outcome: "connected", toolkitSlug: "github" },
        ),
        part(
          "tool-createConnection",
          "output-available",
          { toolkitSlug: "linear" },
          { outcome: "alreadyConnected", toolkitSlug: "linear" },
        ),
        part("tool-createConnection", "input-available", { toolkitSlug: "slack" }),
      ],
    },
  ];

  const QUESTION_INPUT = {
    questions: [
      {
        title: "Which surface should the terminal match?",
        replies: [
          { reply: "The card it sits in", recommended: true },
          { reply: "A fixed dark slab" },
        ],
      },
      {
        title: "Keep wheel containment?",
        replies: [{ reply: "Yes", recommended: true }, { reply: "No" }],
      },
    ],
  };

  const INTERACTIVE_BLOCKS: Block[] = [
    {
      title: "Questions",
      note: "multiChoice expands to the answers, marking the recommended reply.",
      parts: [
        part("tool-multiChoice", "output-available", QUESTION_INPUT, {
          answers: [
            {
              question: "Which surface should the terminal match?",
              selected: "reply",
              reply: "The card it sits in",
            },
            { question: "Keep wheel containment?", selected: "skipped" },
          ],
        }),
      ],
    },
    {
      title: "Questions, awaiting an answer",
      note: "Pending questions shimmer until the member replies.",
      parts: [part("tool-multiChoice", "input-available", QUESTION_INPUT)],
      active: true,
    },
    {
      title: "Multi execute",
      note: "Fans out into web-search and connected-app rows once tool metadata resolves.",
      parts: [
        part("tool-COMPOSIO_MULTI_EXECUTE_TOOL", "output-available", {
          tools: [
            {
              tool_slug: "COMPOSIO_SEARCH_TAVILY_SEARCH",
              arguments: { query: "xterm 6 viewport" },
            },
            { tool_slug: "GITHUB_CREATE_AN_ISSUE", arguments: {} },
          ],
        }),
      ],
    },
  ];

  const fileChange = (path: string, status: string, additions: number, deletions: number) => ({
    path,
    status,
    patch: "@@ -1,2 +1,3 @@\n-const a = 1;\n+const a = 2;\n",
    binary: false,
    additions,
    deletions,
  });

  const CODING_BLOCKS: Block[] = [
    {
      title: "Reads, grouped",
      note: "Two or more consecutive reads collapse into one group row.",
      parts: [
        part("tool-ReadFile", "output-available", { path: "src/lib/TerminalOutput.svelte" }, {}),
        part("tool-ReadFile", "output-available", { path: "src/lib/terminalTheme.ts" }, {}),
        part("tool-SearchFiles", "output-available", { query: "xterm-viewport" }, { matches: [] }),
      ],
    },
    {
      title: "Edits, grouped",
      note: "Consecutive file mutations collapse the same way.",
      parts: [
        part(
          "tool-EditFile",
          "output-available",
          { path: "src/lib/terminalTheme.ts" },
          { changes: [fileChange("src/lib/terminalTheme.ts", "modified", 42, 6)], summary: "" },
        ),
        part(
          "tool-EditFile",
          "output-available",
          { path: "src/lib/terminalSession.svelte.ts" },
          {
            changes: [fileChange("src/lib/terminalSession.svelte.ts", "created", 118, 0)],
            summary: "",
          },
        ),
      ],
    },
    {
      title: "Exploration, grouped",
      note: "Consecutive list and search steps collapse into one exploration row.",
      parts: [
        part("tool-ListFiles", "output-available", { path: "apps/dashboard" }, {}),
        part("tool-SearchFiles", "output-available", { query: "onkeydown" }, { matches: [] }),
        part("tool-SearchFiles", "output-available", { query: "keydown" }, { matches: [] }),
        part("tool-SearchFiles", "output-available", { query: "toast." }, { matches: [] }),
        part("tool-SearchFiles", "output-available", { query: "confetti" }, { matches: [] }),
      ],
    },
    {
      title: "Single coding steps",
      note: "Ungrouped coding rows, each carrying its own icon.",
      parts: [
        part("tool-ListFiles", "output-available", { path: "src/lib" }, {}),
        part("tool-GetWorkStatus", "output-available", {}, {}),
      ],
    },
  ];

  const MIXED = [
    reasoning(`**Reading the terminal surface**\n${REASONING_BODY}`),
    part("tool-SetTodos", "output-available", { todos: TODOS }),
    part("tool-ReadFile", "output-available", { path: "src/lib/TerminalOutput.svelte" }, {}),
    part("tool-ReadFile", "output-available", { path: "src/lib/terminalTheme.ts" }, {}),
    part("tool-COMPOSIO_SEARCH_TOOLS", "output-available", {
      queries: [{ use_case: "post a message to a channel" }],
    }),
    reasoning("**Confirming the override order**"),
  ];

  const CHAIN_BLOCKS: Block[] = [
    {
      title: "Settled",
      note: "A finished chain, collapsed until opened.",
      parts: MIXED,
    },
    {
      title: "Working",
      note: "The same chain mid-turn: open, with the last step shimmering.",
      parts: MIXED.slice(0, 4),
      active: true,
    },
    {
      title: "No steps",
      note: "A chain with no parts renders the label alone, with no disclosure control.",
      parts: [],
    },
  ];
</script>

{#snippet chain(parts: ReadonlyArray<ChainPart>, active: boolean)}
  <AssistantMessageChain
    segment={segment(parts, !active)}
    timing={timingFor(parts.length)}
    turnActive={active}
    line={DEFAULT_WORKING_LINE}
  />
{/snippet}

{#snippet block(entry: Block)}
  <section class="mb-8">
    <h2 class="text-foreground text-xs font-medium tracking-wide uppercase">{entry.title}</h2>
    <p class="text-muted-foreground mt-1 mb-3 text-xs leading-5">{entry.note}</p>
    <div class="border-border/70 bg-background rounded-lg border px-4 py-3">
      {@render chain(entry.parts, entry.active ?? false)}
    </div>
  </section>
{/snippet}

{#snippet page(heading: string, blocks: ReadonlyArray<Block>)}
  <QueryClientProvider client={queryClient}>
    <main class="bg-background text-foreground min-h-screen px-5 py-8 sm:px-8">
      <div class="mx-auto max-w-2xl">
        <h1 class="text-foreground mb-6 text-base font-medium">{heading}</h1>
        {#each blocks as entry (entry.title)}
          {@render block(entry)}
        {/each}
      </div>
    </main>
  </QueryClientProvider>
{/snippet}

<Story name="Reasoning"> {@render page("Reasoning steps", REASONING_BLOCKS)} </Story>

<Story name="Todos"> {@render page("Todo steps", TODO_BLOCKS)} </Story>

<Story name="Tools"> {@render page("Tool steps", TOOL_BLOCKS)} </Story>

<Story name="Questions and fan-out">
  {@render page("Interactive steps", INTERACTIVE_BLOCKS)}
</Story>

<Story name="Coding and groups">
  {@render page("Coding steps and group rows", CODING_BLOCKS)}
</Story>

<Story name="Full chain"> {@render page("Every row type in one chain", CHAIN_BLOCKS)} </Story>
