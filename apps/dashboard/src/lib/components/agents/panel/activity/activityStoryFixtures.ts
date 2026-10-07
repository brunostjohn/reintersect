// i18n-ignore-file: sample task descriptions, commands and output for stories and tests
import type { AgentCodingCommandState } from "@reintersect/database/zero";
import type { ConversationTask } from "$lib/components/agents/activity/types";
import type { AllParts } from "$lib/components/agents/parts/types";
import type { FakeActivityScripts } from "./fakeTaskChunkTransport";
import type { TaskOutputChunk } from "./types.ts";
import { HARNESS_CLAUDE_TURN_PARTS } from "@reintersect/database/agentFixtures";
import { Array } from "effect";
import {
  conversationTask,
  FIXTURE_CONVERSATION_ID,
} from "$lib/components/agents/activity/taskFixtures";

const SECOND_MS = 1000;

const MINUTE_MS = 60 * SECOND_MS;

const NOW = Date.now();

const CLAUDE_TURN = HARNESS_CLAUDE_TURN_PARTS as unknown as ReadonlyArray<AllParts>;

const SETTLED_STEP_COUNT = 9;

const UNFINISHED_STEPS = [
  { type: "step-start" },
  {
    type: "tool-read",
    toolCallId: "toolu_unfinished_read",
    state: "input-available",
    providerExecuted: true,
    input: { file_path: "src/billing/webhooks.ts" },
  },
  {
    type: "tool-bash",
    toolCallId: "toolu_unfinished_tests",
    state: "input-available",
    providerExecuted: true,
    input: {
      command: "pnpm vitest src/billing/webhooks.test.ts",
      description: "Run the webhook tests",
    },
  },
] as unknown as ReadonlyArray<AllParts>;

const ago = (ms: number) => NOW - ms;

const running = (startedMsAgo: number) => ({
  state: "Running" as const,
  startedAt: ago(startedMsAgo),
  updatedAt: ago(2 * SECOND_MS),
});

const finished = (
  state: "Completed" | "Failed" | "Cancelled" | "Lost",
  startedMsAgo: number,
  durationMs: number,
) => ({
  state,
  startedAt: ago(startedMsAgo),
  finishedAt: state === "Lost" ? null : ago(startedMsAgo - durationMs),
  updatedAt: ago(startedMsAgo - durationMs),
});

export const STORY_TASK_IDS = {
  auditSubagent: "task-audit-webhooks",
  mapSubagent: "task-map-invoices",
  devServer: "task-dev-server",
  pythonCommand: "task-python",
  repositorySetup: "task-setup-billing",
  lint: "task-lint",
  prChecks: "task-pr-checks",
} as const;

export const STORY_COMMAND_ID = "command-python";

export const CLAUDE_CODE_TASKS: ReadonlyArray<ConversationTask> = [
  conversationTask({
    id: STORY_TASK_IDS.auditSubagent,
    kind: "Subagent",
    toolCallId: "toolu_audit",
    description: "Audit the billing webhook retries",
    activity: "Reading src/billing/webhooks.ts",
    ...running(84 * SECOND_MS),
  }),
  conversationTask({
    id: STORY_TASK_IDS.devServer,
    kind: "BackgroundCommand",
    toolCallId: "toolu_dev",
    description: "pnpm dev --port 3000",
    activity: "GET /api/invoices 200 in 38ms",
    ...running(5 * MINUTE_MS),
  }),
  conversationTask({
    id: STORY_TASK_IDS.mapSubagent,
    kind: "Subagent",
    toolCallId: "toolu_map",
    description: "Map where invoices are created",
    summary: "Invoices are created in two places: the checkout webhook and the monthly job.",
    ...finished("Completed", 12 * MINUTE_MS, 3 * MINUTE_MS + 12 * SECOND_MS),
  }),
];

export const MONITOR_TASKS: ReadonlyArray<ConversationTask> = [
  conversationTask({
    id: STORY_TASK_IDS.prChecks,
    kind: "Monitor",
    toolCallId: "toolu_pr_checks",
    description: "PR 1948 CI checks",
    activity: "test (2/4): pending",
    ...running(6 * MINUTE_MS),
  }),
  conversationTask({
    id: "task-staging-deploy",
    kind: "Monitor",
    toolCallId: "toolu_staging_deploy",
    description: "Staging deploy logs",
    summary: "Deploy 7ea77ac is healthy",
    ...finished("Completed", 25 * MINUTE_MS, 4 * MINUTE_MS),
  }),
  conversationTask({
    id: "task-e2e-shard",
    kind: "Monitor",
    toolCallId: "toolu_e2e_shard",
    description: "E2E shard 3 retries",
    summary: "gh: HTTP 401: Bad credentials",
    ...finished("Failed", 40 * MINUTE_MS, 12 * SECOND_MS),
  }),
  conversationTask({
    id: "task-review-wait",
    kind: "Monitor",
    toolCallId: "toolu_review_wait",
    description: "Adversarial review to finish",
    summary: "Timed out after 30 minutes",
    ...finished("Cancelled", 70 * MINUTE_MS, 30 * MINUTE_MS),
  }),
];

export const REINTERSECT_TASKS: ReadonlyArray<ConversationTask> = [
  conversationTask({
    id: STORY_TASK_IDS.repositorySetup,
    kind: "RepositorySetup",
    repositoryId: "repository-billing",
    description: "Set up acme/billing",
    activity: "Installing dependencies",
    ...running(2 * MINUTE_MS),
  }),
  conversationTask({
    id: STORY_TASK_IDS.pythonCommand,
    kind: "Command",
    commandId: STORY_COMMAND_ID,
    description: "python3 -i scripts/inspect_results.py",
    activity: ">>> print(len(results))",
    ...running(40 * SECOND_MS),
  }),
  conversationTask({
    id: STORY_TASK_IDS.lint,
    kind: "Command",
    commandId: "command-lint",
    description: "pnpm lint",
    summary: "Exited with code 0",
    ...finished("Completed", 9 * MINUTE_MS, 21 * SECOND_MS),
  }),
];

const MANY_SUBAGENTS = [
  { description: "Check the Stripe signature header", state: "Completed" },
  { description: "Find every caller of createInvoice", state: "Failed" },
  { description: "Read the retry policy docs", state: "Completed" },
  { description: "Compare staging and production env", state: "Completed" },
  { description: "Summarise the failing test", state: "Lost" },
  { description: "List the migrations since June", state: "Completed" },
] as const;

export const MANY_TASKS: ReadonlyArray<ConversationTask> = [
  ...CLAUDE_CODE_TASKS,
  ...Array.map(MANY_SUBAGENTS, ({ description, state }, index) =>
    conversationTask({
      id: `task-many-${index}`,
      kind: "Subagent",
      toolCallId: `toolu_many_${index}`,
      description,
      summary: state === "Failed" ? "The provider rate limited the subagent." : null,
      ...finished(state, (20 + index * 3) * MINUTE_MS, (40 + index * 15) * SECOND_MS),
    }),
  ),
  conversationTask({
    id: "task-many-tests",
    kind: "BackgroundCommand",
    toolCallId: "toolu_many_tests",
    description: "pnpm vitest --watch",
    summary: "Stopped when the turn ended",
    ...finished("Cancelled", 45 * MINUTE_MS, 6 * MINUTE_MS),
  }),
  conversationTask({
    id: "task-many-build",
    kind: "BackgroundCommand",
    toolCallId: "toolu_many_build",
    description: "pnpm build && pnpm preview",
    activity: "Building for production…",
    ...running(38 * SECOND_MS),
  }),
  conversationTask({
    id: "task-many-long",
    kind: "Subagent",
    toolCallId: "toolu_many_long",
    description: "Trace why the monthly invoice job sometimes double-charges annual customers",
    activity: "Running pnpm vitest src/billing/monthlyInvoices.test.ts --reporter verbose",
    ...running(40 * MINUTE_MS),
  }),
];

const DEV_SERVER_LINES = [
  "> acme-billing@0.4.0 dev /reintersect/sandbox/repositories/acme-billing\r\n",
  "> vite dev --port 3000\r\n",
  "\r\n",
  "  \x1b[32mVITE v6.3.1\x1b[0m  ready in \x1b[1m812\x1b[0m ms\r\n",
  "\r\n",
  "  \x1b[32m➜\x1b[0m  \x1b[1mLocal\x1b[0m:   http://localhost:3000/\r\n",
  "  \x1b[2m➜  Network: use --host to expose\x1b[0m\r\n",
  "GET /api/invoices 200 in 41ms\r\n",
  "GET /api/customers/cus_Q2 200 in 18ms\r\n",
  "POST /api/webhooks/stripe 400 in 6ms\r\n",
  "\x1b[33mwarn\x1b[0m: signature header missing on retry 2\r\n",
  "GET /api/invoices 200 in 38ms\r\n",
  ...Array.makeBy(14, (index) => `GET /api/invoices?page=${index + 2} 200 in ${20 + index}ms\r\n`),
];

const PYTHON_LINES = [
  "Python 3.12.4 (main, Jun  6 2024, 18:26:44) [GCC 12.2.0] on linux\r\n",
  ">>> import json\r\n",
  ">>> results = json.load(open('results.json'))\r\n",
  ">>> print(len(results))\r\n",
  "42\r\n",
  ">>> ",
];

const PR_CHECK_LINES = [
  "lint: pending, typecheck: pending, test (1/4): pending, test (2/4): pending\r\n",
  "lint: pass\r\n",
  "typecheck: pass\r\n",
  "test (1/4): pass\r\n",
  "test (2/4): pending\r\n",
];

const outputChunks = (lines: ReadonlyArray<string>): ReadonlyArray<TaskOutputChunk> =>
  Array.map(lines, (content, index) => ({ cursor: index + 1, stream: "Stdout", content }));

const withToolCallSuffix = (parts: ReadonlyArray<AllParts>, suffix: string) =>
  Array.map(parts, (part) =>
    "toolCallId" in part
      ? ({ ...part, toolCallId: `${part.toolCallId}_${suffix}` } as AllParts)
      : part,
  );

export const SUBAGENT_PARTS = CLAUDE_TURN;

export const UNFINISHED_SUBAGENT_PARTS: ReadonlyArray<AllParts> = [
  ...Array.take(CLAUDE_TURN, SETTLED_STEP_COUNT),
  ...UNFINISHED_STEPS,
];

export const LONG_SUBAGENT_PARTS = Array.flatMap(Array.range(1, 6), (round) =>
  withToolCallSuffix(CLAUDE_TURN, `r${round}`),
);

export const ACTIVITY_OUTPUT_SCRIPTS: FakeActivityScripts = {
  output: {
    [`task:${FIXTURE_CONVERSATION_ID}:${STORY_TASK_IDS.devServer}`]: {
      kind: "chunks",
      chunks: outputChunks(DEV_SERVER_LINES),
    },
    [`command:${FIXTURE_CONVERSATION_ID}:${STORY_COMMAND_ID}`]: {
      kind: "chunks",
      chunks: outputChunks(PYTHON_LINES),
    },
    [`command:${FIXTURE_CONVERSATION_ID}:command-lint`]: {
      kind: "chunks",
      chunks: outputChunks(["> eslint .\r\n", "\r\n", "No problems found.\r\n"]),
    },
    [`task:${FIXTURE_CONVERSATION_ID}:${STORY_TASK_IDS.prChecks}`]: {
      kind: "chunks",
      chunks: outputChunks(PR_CHECK_LINES),
    },
  },
};

export const storyCommandRow = (commandId: string, state: AgentCodingCommandState) => ({
  id: commandId,
  sandboxId: "sandbox-story",
  repositoryId: null,
  initiatedByMemberId: "member-story",
  personalEnvironmentIncluded: false,
  vercelSessionId: "session-story",
  vercelCommandId: `vercel-${commandId}`,
  command: "python3 -i scripts/inspect_results.py",
  cwd: "/reintersect/sandbox",
  mode: "Background",
  interactive: commandId === STORY_COMMAND_ID,
  state,
  startedAt: ago(40 * SECOND_MS),
  finishedAt: state === "Running" ? null : NOW,
  exitCode: null,
  outputCursor: 6,
  outputBytes: 240,
  outputLines: 6,
  outputEndsWithNewline: false,
  firstDiagnostic: null,
  nextWatchAt: null,
  watchAttempts: 0,
  createdAt: ago(40 * SECOND_MS),
  updatedAt: NOW,
});
