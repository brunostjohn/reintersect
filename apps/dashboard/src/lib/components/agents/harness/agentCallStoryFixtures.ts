// i18n-ignore-file: sample subagent messages, replies and task rows for stories
import type { ConversationTask } from "$lib/components/agents/activity/types";
import { conversationTask } from "$lib/components/agents/activity/taskFixtures";

type TaskFields = Partial<ConversationTask> & Pick<ConversationTask, "id" | "description">;

const SECOND_MS = 1000;

const MINUTE_MS = 60 * SECOND_MS;

const NOW = Date.now();

const CLAUDE_AGENT_ID = "abaab2e3eec37b986";

const CODEX_AGENT_IDS = {
  invoices: "019a1121-ca7e-74d0-95c3-f319b8839475",
  refunds: "019a1121-ca7e-74d0-95c3-f319b8839476",
  envVars: "019a1121-ca7e-74d0-95c3-f319b8839477",
} as const;

const AUDIT_MESSAGE = `Also check what happens when the retry cap is hit.

Does the job dead-letter the event, or does it drop it silently?`;

const LONG_MESSAGE = Array.from(
  { length: 9 },
  (_, index) =>
    `${index + 1}. Read \`src/billing/webhooks/handler${index}.ts\` and note every place it retries, how long it waits between tries, and what it logs when it gives up.`,
).join("\n");

const tool = (type: string, toolCallId: string, fields: Record<string, unknown>) => ({
  type,
  toolCallId,
  state: "output-available",
  providerExecuted: true,
  ...fields,
});

const subagentRow = ({ id, description, ...fields }: TaskFields) =>
  conversationTask({
    id,
    kind: "Subagent",
    description,
    startedAt: NOW - 4 * MINUTE_MS,
    updatedAt: NOW - 2 * SECOND_MS,
    subagentConversationId: `child-${id}`,
    ...fields,
  });

const finished = (state: ConversationTask["state"]) => ({
  state,
  finishedAt: NOW - MINUTE_MS,
  updatedAt: NOW - MINUTE_MS,
});

const AUDIT_TASK = subagentRow({
  id: "task-audit-retries",
  description: "Audit the webhook retries",
  toolCallId: "toolu_agent_audit",
  harnessAgentId: CLAUDE_AGENT_ID,
  activity: "Reading src/billing/webhooks.ts",
});

const CODEX_TASKS = {
  invoices: subagentRow({
    id: "task-map-invoices",
    description: "Map where invoices are created",
    toolCallId: "call_spawn_invoices",
    harnessAgentId: CODEX_AGENT_IDS.invoices,
  }),
  refunds: subagentRow({
    id: "task-check-refunds",
    description: "Check the refund flow",
    toolCallId: "call_spawn_refunds",
    harnessAgentId: CODEX_AGENT_IDS.refunds,
  }),
  envVars: subagentRow({
    id: "task-list-env-vars",
    description: "List the billing env vars",
    toolCallId: "call_spawn_env_vars",
    harnessAgentId: CODEX_AGENT_IDS.envVars,
  }),
};

const INVOICES_REPLY =
  "Invoices are created in two places: the checkout webhook and the monthly billing job.";

export const AGENT_CALL_TASKS = {
  claude: [AUDIT_TASK],
  claudeStopped: [{ ...AUDIT_TASK, ...finished("Cancelled") }],
  codex: [CODEX_TASKS.invoices, CODEX_TASKS.refunds, CODEX_TASKS.envVars],
  codexFinished: [
    { ...CODEX_TASKS.invoices, ...finished("Completed"), summary: INVOICES_REPLY },
    CODEX_TASKS.refunds,
    { ...CODEX_TASKS.envVars, ...finished("Failed") },
  ],
};

const sent = (fields: Record<string, unknown>) =>
  tool("tool-SendMessage", "toolu_send_audit", {
    input: { to: CLAUDE_AGENT_ID, summary: "Check the retry cap", message: AUDIT_MESSAGE },
    ...fields,
  });

export const CLAUDE_MESSAGES = {
  sending: sent({ state: "input-available" }),
  sent: sent({
    output: {
      success: true,
      message: `Message queued for delivery to ${CLAUDE_AGENT_ID} at its next tool round.`,
      pin: { id: CLAUDE_AGENT_ID },
    },
  }),
  resumed: sent({
    output: {
      success: true,
      message: `Resuming agent ${CLAUDE_AGENT_ID}`,
      resumedAgentId: CLAUDE_AGENT_ID,
    },
  }),
  undelivered: sent({ output: { success: false, message: "Agent was stopped by the user." } }),
  long: sent({
    input: { to: CLAUDE_AGENT_ID, summary: "Every retry path", message: LONG_MESSAGE },
    output: { success: true, pin: { id: CLAUDE_AGENT_ID } },
  }),
};

const ALL_THREE = [CODEX_AGENT_IDS.invoices, CODEX_AGENT_IDS.refunds, CODEX_AGENT_IDS.envVars];

export const CODEX_CALLS = {
  spawn: tool("tool-Agent", "call_spawn_invoices", {
    input: {
      description: "Map where invoices are created",
      prompt: "Map where invoices are created. Name each file and the function that creates one.",
      reasoningEffort: "medium",
    },
    output: { status: "async_launched", isAsync: true, agentId: CODEX_AGENT_IDS.invoices },
  }),
  sendInput: tool("tool-send_input", "call_send_invoices", {
    input: {
      target: CODEX_AGENT_IDS.invoices,
      message: "Also note which of those paths retries on failure.",
    },
    output: { agents: [{ agentId: CODEX_AGENT_IDS.invoices, status: "running" }] },
  }),
  waitingOne: tool("tool-wait_agent", "call_wait_invoices", {
    state: "input-available",
    input: { targets: [CODEX_AGENT_IDS.invoices] },
  }),
  waitedOne: tool("tool-wait_agent", "call_wait_invoices", {
    input: { targets: [CODEX_AGENT_IDS.invoices] },
    output: {
      timedOut: false,
      agents: [{ agentId: CODEX_AGENT_IDS.invoices, status: "completed", message: INVOICES_REPLY }],
    },
  }),
  waitingThree: tool("tool-wait_agent", "call_wait_three", {
    state: "input-available",
    input: { targets: ALL_THREE },
  }),
  waitedThree: tool("tool-wait_agent", "call_wait_three", {
    input: { targets: ALL_THREE },
    output: {
      timedOut: false,
      agents: [
        { agentId: CODEX_AGENT_IDS.invoices, status: "completed", message: INVOICES_REPLY },
        { agentId: CODEX_AGENT_IDS.refunds, status: "running" },
        {
          agentId: CODEX_AGENT_IDS.envVars,
          status: "errored",
          message: "The sandbox refused to read .env.production.",
        },
      ],
    },
  }),
  timedOut: tool("tool-wait_agent", "call_wait_timeout", {
    input: { targets: [CODEX_AGENT_IDS.invoices, CODEX_AGENT_IDS.refunds] },
    output: {
      timedOut: true,
      agents: [
        { agentId: CODEX_AGENT_IDS.invoices, status: "running" },
        { agentId: CODEX_AGENT_IDS.refunds, status: "running" },
      ],
    },
  }),
  close: tool("tool-close_agent", "call_close_invoices", {
    input: { target: CODEX_AGENT_IDS.invoices },
    output: { agents: [{ agentId: CODEX_AGENT_IDS.invoices, status: "shutdown" }] },
  }),
  resume: tool("tool-resume_agent", "call_resume_invoices", {
    input: { target: CODEX_AGENT_IDS.invoices },
    output: { agents: [{ agentId: CODEX_AGENT_IDS.invoices, status: "pendingInit" }] },
  }),
};
