import type { ConversationTask } from "$lib/components/agents/activity/types";
import type { GroupedSubagent } from "./subagentGroups";
import { HARNESS_CLAUDE_ACTIVITY_PARTS } from "@reintersect/database/agentFixtures";
import { Array, Option, Predicate } from "effect";
import { CLAUDE_MAPPED_RAW } from "./harnessCoverageFixtures";
import { SUBAGENT_STEPS, TOOL_STEPS } from "./harnessShowcaseFixtures";
import { SUBAGENT_GROUPS } from "./taskStepStoryFixtures";

interface GroupTurn {
  readonly parts: ReadonlyArray<unknown>;
  readonly tasks: ReadonlyArray<ConversationTask>;
}

interface CapturedPart {
  readonly toolCallId: string;
}

interface GroupSource {
  readonly parts: ReadonlyArray<GroupedSubagent>;
  readonly tasks: ReadonlyArray<ConversationTask>;
}

const LAUNCHED = { isAsync: true, status: "async_launched" };

const raw = (type: string, toolCallId: string, fields: Record<string, unknown>) => ({
  type,
  toolCallId,
  state: "output-available",
  providerExecuted: true,
  ...fields,
});

const isCaptured =
  (toolCallId: string) =>
  (part: unknown): part is CapturedPart =>
    Predicate.hasProperty(part, "toolCallId") && part.toolCallId === toolCallId;

const partWithId = (parts: ReadonlyArray<unknown>, toolCallId: string) =>
  Option.getOrThrow(Array.findFirst(parts, isCaptured(toolCallId)));

const MAPPED_SUBAGENT = SUBAGENT_STEPS.settled.step;

const SUBAGENT_INPUT = {
  description: MAPPED_SUBAGENT.description,
  subagent_type: MAPPED_SUBAGENT.subagentType,
  prompt: MAPPED_SUBAGENT.prompt,
};

export const SUBAGENT_PARTS = {
  running: raw("tool-Agent", "agent-running", { state: "input-available", input: SUBAGENT_INPUT }),
  settled: raw("tool-Agent", "agent-settled", {
    input: SUBAGENT_INPUT,
    output: {
      status: "completed",
      agentId: MAPPED_SUBAGENT.agentId,
      content: [{ type: "text", text: MAPPED_SUBAGENT.result }],
    },
  }),
  background: partWithId(HARNESS_CLAUDE_ACTIVITY_PARTS, "toolu_01F29zprcFtGYnUJZHkSZbuD"),
  failed: raw("tool-Agent", "agent-failed", {
    state: "output-error",
    input: { description: MAPPED_SUBAGENT.description, prompt: MAPPED_SUBAGENT.prompt },
    errorText: "Subagent stopped: the model returned an overloaded error.",
  }),
  undescribed: raw("tool-Agent", "agent-undescribed", { state: "input-available", input: {} }),
};

const DEV_SERVER = {
  command: "pnpm dev --port 5173",
  description: "Start the dev server",
  run_in_background: true,
};

export const BACKGROUND_COMMAND_PARTS = {
  running: raw("tool-bash", "command-running", { state: "input-available", input: DEV_SERVER }),
  settled: partWithId(HARNESS_CLAUDE_ACTIVITY_PARTS, "toolu_01J5HmMZhwN3F7FgjxQ8Q1Wj"),
  failed: raw("tool-bash", "command-failed", {
    state: "output-error",
    input: DEV_SERVER,
    errorText: "spawn /bin/bash ENOENT",
  }),
};

const LSP_INPUT = { operation: "findReferences", filePath: "src/lib/retry.ts", line: 4 };

export const TOOL_PARTS = {
  running: raw("tool-LSP", "tool-running", { state: "input-available", input: LSP_INPUT }),
  settled: raw("tool-LSP", "tool-settled", {
    input: LSP_INPUT,
    output: TOOL_STEPS.settled.step.output,
  }),
  failed: raw("tool-EnterWorktree", "tool-failed", {
    state: "output-error",
    input: { name: "retry-jitter" },
    errorText: "fatal: 'retry-jitter' is already checked out",
  }),
  mcp: {
    ...raw("dynamic-tool", "tool-mcp", { input: { id: "REI-412" } }),
    toolName: "mcp__linear__get_issue",
    output: TOOL_STEPS.mcp.step.output,
  },
  empty: raw("tool-ExitWorktree", "tool-empty", { input: {} }),
};

const WEB_FETCH_INPUT = {
  url: "https://svelte.dev/docs/svelte/$effect",
  prompt: "When does an effect re-run, and how do I stop it tracking a value?",
};

export const DETAIL_PARTS = {
  webPageRunning: raw("tool-WebFetch", "fetch-running", {
    state: "input-available",
    input: WEB_FETCH_INPUT,
  }),
  webPageSettled: partWithId(CLAUDE_MAPPED_RAW, "toolu_fetch_1"),
  webPageFailed: raw("tool-WebFetch", "fetch-failed", {
    state: "output-error",
    input: { url: "https://intranet.example/wiki/retries", prompt: "Summarise the policy." },
    errorText: "Request failed with status 403: Forbidden",
  }),
  webPageStopped: raw("tool-WebFetch", "fetch-stopped", {
    state: "input-available",
    input: WEB_FETCH_INPUT,
  }),
  webPageEmpty: raw("tool-WebFetch", "fetch-empty", { input: {} }),
  planRunning: raw("tool-ExitPlanMode", "plan-running", { state: "input-streaming", input: {} }),
  planSettled: partWithId(CLAUDE_MAPPED_RAW, "toolu_exit_plan"),
  skillSettled: partWithId(CLAUDE_MAPPED_RAW, "toolu_skill_1"),
  skillFailed: raw("tool-Skill", "skill-failed", {
    state: "output-error",
    input: { skill: "release-notes" },
    errorText: "Unknown skill: release-notes",
  }),
  monitorSettled: partWithId(CLAUDE_MAPPED_RAW, "toolu_monitor_1"),
};

export const BOOKKEEPING_PARTS = [
  raw("tool-ToolSearch", "toolu_search_quiet", {
    input: { query: "select:WebFetch", max_results: 1 },
    output: { matches: ["WebFetch"], query: "select:WebFetch", total_deferred_tools: 16 },
  }),
  raw("tool-TaskOutput", "toolu_poll_quiet", {
    input: { task_id: "b7k2m9q4x", block: false, timeout: 1000 },
    output: { retrieval_status: "success" },
  }),
  raw("tool-TaskStop", "toolu_stop_quiet", {
    input: { task_id: "b7k2m9q4x" },
    output: { message: "Stopped" },
  }),
];

const groupTurn = ({ parts, tasks }: GroupSource): GroupTurn => ({
  parts: Array.map(parts, ({ part, step }) =>
    raw("tool-Agent", part.toolCallId, {
      input: {
        description: step.description,
        subagent_type: step.subagentType,
        prompt: step.prompt,
        run_in_background: true,
      },
      output: { ...LAUNCHED, agentId: `agent-${part.toolCallId}` },
    }),
  ),
  tasks,
});

export const SUBAGENT_GROUP_TURNS = {
  two: groupTurn(SUBAGENT_GROUPS.two),
  twelve: groupTurn(SUBAGENT_GROUPS.twelve),
  mixed: groupTurn(SUBAGENT_GROUPS.mixed),
  stillRunning: groupTurn(SUBAGENT_GROUPS.stillRunning),
  withoutRows: groupTurn(SUBAGENT_GROUPS.withoutRows),
};
