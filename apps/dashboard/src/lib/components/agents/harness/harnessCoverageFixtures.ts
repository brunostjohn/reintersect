import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import type { AllParts, ChainPart } from "$lib/components/agents/parts/types";
import type { HarnessItemOptions, HarnessStepPart } from "./types";
import { foldAssistantTranscript, projectItemPreview } from "@reintersect/database/agentTranscript";
import { Array, Option } from "effect";
import { harnessChainItems, normalizeHarnessItem } from "./harnessItems";

const TASK_DIRECTORY = "/tmp/claude-1000/-reintersect-sandbox/5c1e9a7d-0b3f-4f0e-9d4c-2a7a1c6d9e10";

const PLAN = `## Add jitter to the retry ladder

1. Read \`retry.ts\` and its tests.
2. Spread each delay by up to 20% so parallel callers stop retrying in lockstep.
3. Cover the spread with a seeded clock test.`;

export const TODOS = [
  { content: "Read the retry helper", status: "completed", activeForm: "Reading the retry helper" },
  { content: "Add jitter", status: "in_progress", activeForm: "Adding jitter" },
  { content: "Run the tests", status: "pending", activeForm: "Running the tests" },
];

const harness = (type: string, fields: Record<string, unknown>) => ({
  type,
  state: "output-available",
  providerExecuted: true,
  ...fields,
});

const claudeRead = (toolCallId: string, path: string) =>
  harness("tool-read", {
    toolCallId,
    input: { file_path: path },
    output: { type: "text", file: { filePath: path, content: "", numLines: 1, startLine: 1 } },
  });

const claudeEdit = (toolCallId: string, path: string) =>
  harness("tool-edit", {
    toolCallId,
    input: { file_path: path, old_string: "const retries = 3;", new_string: "const retries = 5;" },
    output: {
      filePath: path,
      structuredPatch: [
        {
          oldStart: 4,
          oldLines: 1,
          newStart: 4,
          newLines: 1,
          lines: ["-const retries = 3;", "+const retries = 5;"],
        },
      ],
    },
  });

const codexShell = (toolCallId: string, command: string) =>
  harness("tool-bash", {
    toolCallId,
    input: { command },
    output: { exitCode: 0, output: "", status: "completed" },
  });

const visibleItems = (parts: ReadonlyArray<unknown>) =>
  Array.filter(
    foldAssistantTranscript(parts as ReadonlyArray<TranscriptPart>).items,
    ({ hidden }) => !hidden,
  );

export const harnessTurnItems = (parts: ReadonlyArray<unknown>) => {
  const visible = visibleItems(parts);

  return {
    items: Array.map(visible, (item) => ({
      part: projectItemPreview(item) as ChainPart,
      partIndex: item.partIndex,
    })),
    fullParts: new Map(
      Array.map(
        visible,
        ({ part, displayPart, partIndex }) =>
          [partIndex, (displayPart ?? part) as ChainPart] as const,
      ),
    ),
  };
};

export const harnessChain = (parts: ReadonlyArray<unknown>, options: HarnessItemOptions) => {
  const { items, fullParts } = harnessTurnItems(parts);

  return Array.map(harnessChainItems(items, { ...options, fullParts }), ({ part }) => part);
};

const LIVE: HarnessItemOptions = { live: true };

const ENDED: HarnessItemOptions = { live: false };

export const CLAUDE_QUIET_RAW = [
  { type: "step-start" },
  harness("tool-TodoWrite", {
    toolCallId: "toolu_todo_1",
    input: { todos: TODOS.slice(0, 1) },
    output: {},
  }),
  claudeRead("toolu_read_1", "src/lib/retry.ts"),
  harness("tool-ToolSearch", {
    toolCallId: "toolu_search_1",
    input: { query: "select:WebFetch", max_results: 1 },
    output: { matches: ["WebFetch"], query: "select:WebFetch", total_deferred_tools: 16 },
  }),
  claudeRead("toolu_read_2", "src/lib/retry.test.ts"),
  harness("tool-TodoWrite", {
    toolCallId: "toolu_todo_2",
    input: { todos: TODOS },
    output: {},
  }),
  claudeRead("toolu_read_3", "src/lib/clock.ts"),
  harness("tool-bash", {
    toolCallId: "toolu_dev_1",
    input: { command: "pnpm dev", description: "Start the dev server", run_in_background: true },
    output: { stdout: "", stderr: "", interrupted: false, backgroundTaskId: "b7k2m9q4x" },
  }),
  harness("tool-TaskOutput", {
    toolCallId: "toolu_poll_1",
    input: { task_id: "b7k2m9q4x", block: false, timeout: 1000 },
    output: { retrieval_status: "success" },
  }),
  claudeRead("toolu_read_output", `${TASK_DIRECTORY}/tasks/b7k2m9q4x.output`),
  harness("tool-EnterPlanMode", {
    toolCallId: "toolu_plan_mode",
    input: {},
    output: {},
  }),
  harness("tool-ListMcpResourcesTool", {
    toolCallId: "toolu_mcp_list",
    input: {},
    output: [],
  }),
  claudeEdit("toolu_edit_1", "src/lib/retry.ts"),
  claudeEdit("toolu_edit_2", "src/lib/clock.ts"),
  harness("tool-TaskStop", {
    toolCallId: "toolu_stop_1",
    input: { task_id: "b7k2m9q4x" },
    output: { message: "Stopped" },
  }),
];

export const CLAUDE_QUIET_TURN = harnessChain(CLAUDE_QUIET_RAW, LIVE);

export const CLAUDE_MAPPED_RAW = [
  { type: "step-start" },
  harness("tool-WebFetch", {
    toolCallId: "toolu_fetch_1",
    input: {
      url: "https://svelte.dev/docs/svelte/$effect",
      prompt: "When does an effect re-run, and how do I stop it tracking a value?",
    },
    output: {
      url: "https://svelte.dev/docs/svelte/$effect",
      code: 200,
      codeText: "OK",
      bytes: 48_211,
      result:
        "An effect re-runs when any state it read during its last run changes. Wrap a read in `untrack` to use the value without depending on it.",
      durationMs: 812,
    },
  }),
  harness("tool-Skill", {
    toolCallId: "toolu_skill_1",
    input: { skill: "frontend-design" },
    output: { success: true, commandName: "frontend-design" },
  }),
  harness("tool-NotebookEdit", {
    toolCallId: "toolu_notebook_1",
    input: {
      notebook_path: "analysis/retries.ipynb",
      new_source: "delays = [jitter(base * 2**n) for n in range(6)]\nplot(delays)",
      cell_type: "code",
      edit_mode: "insert",
    },
    output: { notebook_path: "analysis/retries.ipynb", edit_mode: "insert" },
  }),
  harness("tool-ExitPlanMode", {
    toolCallId: "toolu_exit_plan",
    input: { plan: PLAN },
    output: { plan: PLAN, isAgent: false },
  }),
  harness("tool-Monitor", {
    toolCallId: "toolu_monitor_1",
    input: { command: "tail -f logs/dev.log", description: "dev server errors" },
    output: { taskId: "m3c8r1" },
  }),
  harness("tool-TaskList", {
    toolCallId: "toolu_tasks_1",
    input: {},
    output: {
      tasks: [
        { id: "1", subject: "Read the retry helper", status: "completed", blockedBy: [] },
        { id: "2", subject: "Add jitter", status: "in_progress", blockedBy: [] },
        { id: "3", subject: "Run the tests", status: "pending", blockedBy: [] },
      ],
    },
  }),
];

export const CLAUDE_MAPPED_TURN = harnessChain(CLAUDE_MAPPED_RAW, LIVE);

const PLAN_STEPS = [
  { step: "Read the retry helper", status: "in_progress" },
  { step: "Add jitter", status: "pending" },
  { step: "Run the tests", status: "pending" },
];

export const CODEX_READS_RAW = [
  { type: "step-start" },
  harness("tool-update_plan", {
    toolCallId: "call_plan_1",
    input: { plan: PLAN_STEPS },
    output: "Plan updated",
  }),
  codexShell("call_sed_1", "/bin/bash -lc 'sed -n 1,120p src/lib/retry.ts'"),
  codexShell("call_nl_1", `/bin/bash -lc "nl -ba src/lib/retry.test.ts | sed -n '1,80p'"`),
  {
    ...codexShell("call_rg_1", "/bin/bash -lc 'rg -n backoff src'"),
    input: {
      command: "/bin/bash -lc 'rg -n backoff src'",
      commandActions: [
        { type: "search", command: "rg -n backoff src", query: "backoff", path: "src" },
      ],
    },
  },
  codexShell("call_ls_1", "/bin/bash -lc 'ls src/lib'"),
  {
    ...codexShell("call_rg_2", "/bin/bash -lc 'rg -n jitter src'"),
    output: { exitCode: 1, output: "", status: "failed" },
  },
  harness("tool-apply_patch", {
    toolCallId: "call_patch_1",
    input:
      "*** Begin Patch\n*** Update File: src/lib/retry.ts\n@@\n-const retries = 3;\n+const retries = 5;\n*** End Patch\n",
    output:
      "Exit code: 0\nWall time: 0 seconds\nOutput:\nSuccess. Updated the following files:\nM src/lib/retry.ts\n",
  }),
  harness("tool-update_plan", {
    toolCallId: "call_plan_2",
    input: {
      plan: [
        { step: "Read the retry helper", status: "completed" },
        { step: "Add jitter", status: "completed" },
        { step: "Run the tests", status: "in_progress" },
      ],
    },
    output: "Plan updated",
  }),
  {
    ...codexShell("call_test_1", "/bin/bash -lc 'pnpm test retry'"),
    output: { exitCode: 0, output: " ✓ src/lib/retry.test.ts (6 tests)\n", status: "completed" },
  },
  codexShell("call_copy_1", "/bin/bash -lc 'cat src/lib/retry.ts > /tmp/retry.ts'"),
];

export const CODEX_READS_TURN = harnessChain(CODEX_READS_RAW, LIVE);

export const STOPPED_RAW = [
  { type: "step-start" },
  harness("tool-read", {
    toolCallId: "toolu_stop_read",
    state: "input-available",
    input: { file_path: "src/lib/retry.ts" },
  }),
  harness("tool-bash", {
    toolCallId: "toolu_stop_bash",
    state: "input-available",
    input: { command: "pnpm test --filter retry", description: "Run the retry tests" },
  }),
  harness("tool-edit", {
    toolCallId: "toolu_stop_edit",
    state: "input-available",
    input: { file_path: "src/lib/retry.ts", old_string: "3", new_string: "5" },
  }),
  harness("tool-Agent", {
    toolCallId: "toolu_stop_agent",
    state: "input-available",
    input: { description: "Audit the retry callers", prompt: "Find every caller of retry()." },
  }),
  harness("tool-WebFetch", {
    toolCallId: "toolu_stop_fetch",
    state: "input-available",
    input: { url: "https://svelte.dev/docs/svelte/$effect", prompt: "When does it re-run?" },
  }),
  harness("tool-LSP", {
    toolCallId: "toolu_stop_lsp",
    state: "input-available",
    input: { operation: "findReferences", filePath: "src/lib/retry.ts", line: 4 },
  }),
];

export const STOPPED_TURN = harnessChain(STOPPED_RAW, ENDED);

export const STILL_RUNNING_TURN = harnessChain(STOPPED_RAW, LIVE);

const stepFrom = (raw: Record<string, unknown>, options: HarnessItemOptions) =>
  Option.getOrThrow(
    Array.findFirst(normalizeHarnessItem(raw as unknown as AllParts, options), (part) =>
      part.type === "harness-step" ? Option.some<HarnessStepPart>(part) : Option.none(),
    ),
  );

const claudeStep = (raw: Record<string, unknown>) => stepFrom(raw, LIVE);

const WEB_FETCH_INPUT = {
  url: "https://svelte.dev/docs/svelte/$effect",
  prompt: "When does an effect re-run, and how do I stop it tracking a value?",
};

export const DETAIL_STEPS = {
  webPageRunning: claudeStep(
    harness("tool-WebFetch", {
      toolCallId: "fetch-running",
      state: "input-available",
      input: WEB_FETCH_INPUT,
    }),
  ),
  webPageSettled: claudeStep(CLAUDE_MAPPED_RAW[1] ?? {}),
  webPageFailed: claudeStep(
    harness("tool-WebFetch", {
      toolCallId: "fetch-failed",
      state: "output-error",
      input: { url: "https://intranet.example/wiki/retries", prompt: "Summarise the policy." },
      errorText: "Request failed with status 403: Forbidden",
    }),
  ),
  webPageStopped: stepFrom(
    harness("tool-WebFetch", {
      toolCallId: "fetch-stopped",
      state: "input-available",
      input: WEB_FETCH_INPUT,
    }),
    ENDED,
  ),
  webPageEmpty: claudeStep(harness("tool-WebFetch", { toolCallId: "fetch-empty", input: {} })),
  planRunning: claudeStep(
    harness("tool-ExitPlanMode", {
      toolCallId: "plan-running",
      state: "input-streaming",
      input: {},
    }),
  ),
  planSettled: claudeStep(CLAUDE_MAPPED_RAW[4] ?? {}),
  skillSettled: claudeStep(CLAUDE_MAPPED_RAW[2] ?? {}),
  skillFailed: claudeStep(
    harness("tool-Skill", {
      toolCallId: "skill-failed",
      state: "output-error",
      input: { skill: "release-notes" },
      errorText: "Unknown skill: release-notes",
    }),
  ),
  monitorSettled: claudeStep(CLAUDE_MAPPED_RAW[5] ?? {}),
};
