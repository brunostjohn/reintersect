// i18n-ignore-file: sample monitor commands, descriptions and events for stories
import type { ConversationTask } from "$lib/components/agents/activity/types";
import { conversationTask } from "$lib/components/agents/activity/taskFixtures";

type TaskFields = Partial<ConversationTask> & Pick<ConversationTask, "state">;

const SECOND_MS = 1000;

const MINUTE_MS = 60 * SECOND_MS;

const NOW = Date.now();

const TOOL_CALL_ID = "toolu_monitor_pr_checks";

export const MONITOR_PART = {
  type: "tool-Monitor",
  toolCallId: TOOL_CALL_ID,
  state: "output-available",
  providerExecuted: true,
  input: {
    command: "gh pr checks 1948 --watch --interval 60",
    description: "PR 1948 CI checks",
  },
  output: { taskId: "bfrk3r0na" },
};

export const FOREGROUND_MONITOR_PART = {
  type: "tool-bash",
  toolCallId: TOOL_CALL_ID,
  state: "input-available",
  providerExecuted: true,
  input: MONITOR_PART.input,
};

const monitorRow = (fields: TaskFields) => [
  conversationTask({
    id: "task-pr-checks",
    kind: "Monitor",
    toolCallId: TOOL_CALL_ID,
    description: "PR 1948 CI checks",
    startedAt: NOW - 6 * MINUTE_MS,
    updatedAt: NOW - 2 * SECOND_MS,
    ...fields,
  }),
];

const settledAt = (durationMs: number) => ({
  startedAt: NOW - 40 * MINUTE_MS,
  finishedAt: NOW - 40 * MINUTE_MS + durationMs,
  updatedAt: NOW - 40 * MINUTE_MS + durationMs,
});

export const MONITOR_TASKS = {
  running: monitorRow({ state: "Running", activity: "test (2/4): pending" }),
  stillRunning: monitorRow({
    state: "Running",
    updatedAt: NOW - 4 * MINUTE_MS,
    activity: "typecheck: pass",
  }),
  completed: monitorRow({
    state: "Completed",
    summary: "ALL DONE: 6 checks passed",
    ...settledAt(11 * MINUTE_MS),
  }),
  failed: monitorRow({
    state: "Failed",
    summary: "gh: HTTP 401: Bad credentials (https://api.github.com/graphql)",
    ...settledAt(3 * SECOND_MS),
  }),
  cancelled: monitorRow({ state: "Cancelled", ...settledAt(30 * MINUTE_MS) }),
  lost: monitorRow({ state: "Lost", ...settledAt(9 * MINUTE_MS) }),
};
