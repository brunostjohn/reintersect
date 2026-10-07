import type { ClaudeSystemEventOptions } from "./fixtureHarnessClaudeParts";
import type { FixtureScript, FixtureScriptContext } from "./fixtureHarnessSteps";
import {
  claudeBashResult,
  claudeFinish,
  claudeFinishStep,
  claudeMessageStop,
  claudeOutputFile,
  claudeRaw,
  claudeSystemEvent,
  claudeTextId,
  claudeToolCall,
  claudeToolCallId,
  claudeToolResult,
  claudeToolStep,
  claudeUuid,
  RESOLVED_SUBAGENT_MODEL,
} from "./fixtureHarnessClaudeParts";
import { FIXTURE_ACTIVITY_PAUSE, FixtureStep, streamStart } from "./fixtureHarnessSteps";

const SUBAGENT_TYPE = "general-purpose";
const SUBAGENT_DESCRIPTION = "List files in the workspace";
const SUBAGENT_PROMPT =
  "List the files in the current directory (/reintersect/sandbox) and report how many there are.";
const SUBAGENT_COMMAND =
  'ls -A /reintersect/sandbox; echo "count: $(ls -A /reintersect/sandbox | wc -l)"';
const SUBAGENT_SUMMARY =
  "`/reintersect/sandbox` contains 3 entries, counting hidden ones:\n\n1. `.reintersect` (hidden)\n2. `.reintersect-attachments` (hidden)\n3. `repositories`";

const BACKGROUND_COMMAND = "for i in 1 2 3 4 5 6 7 8; do echo tick $i; sleep 5; done";
const BACKGROUND_DESCRIPTION = "Run background tick loop";

const MONITOR_COMMAND = "until grep -q 'tick 8' /tmp/ticks.log; do sleep 1; done; echo 'tick 8'";
const MONITOR_DESCRIPTION = "tick loop completion";

const subagentTaskId = ({ turn }: FixtureScriptContext) => `afixture${turn}`;

const backgroundTaskId = ({ turn }: FixtureScriptContext) => `bfixture${turn}`;

const monitorTaskId = ({ turn }: FixtureScriptContext) => `bmonitor${turn}`;

const subagentMessage = (
  context: FixtureScriptContext,
  { label, fields }: ClaudeSystemEventOptions,
) =>
  claudeRaw({
    ...fields,
    parent_tool_use_id: claudeToolCallId(context, 1),
    session_id: context.nativeSessionId,
    uuid: claudeUuid(context, label),
    subagent_type: SUBAGENT_TYPE,
    task_description: SUBAGENT_DESCRIPTION,
  });

const subagentLaunch = (context: FixtureScriptContext) => ({
  index: 1,
  toolName: "Agent",
  nativeName: "Agent",
  input: {
    description: SUBAGENT_DESCRIPTION,
    prompt: SUBAGENT_PROMPT,
    subagent_type: SUBAGENT_TYPE,
    run_in_background: true,
  },
  result: {
    isAsync: true,
    status: "async_launched",
    agentId: subagentTaskId(context),
    description: SUBAGENT_DESCRIPTION,
    resolvedModel: RESOLVED_SUBAGENT_MODEL,
    prompt: SUBAGENT_PROMPT,
    outputFile: claudeOutputFile(context, subagentTaskId(context)),
    canReadOutputFile: true,
  },
  streamed: false,
});

export const claudeSubagent: FixtureScript = (context) => {
  const taskId = subagentTaskId(context);
  const launch = subagentLaunch(context);
  const toolUseId = claudeToolCallId(context, launch.index);
  const subagentToolUseId = `${toolUseId}_subagent`;

  return [
    streamStart(context),
    ...claudeToolCall(context, launch),
    claudeSystemEvent(context, {
      label: "tasks-started",
      fields: {
        subtype: "background_tasks_changed",
        tasks: [{ task_id: taskId, task_type: "local_agent", description: SUBAGENT_DESCRIPTION }],
      },
    }),
    claudeSystemEvent(context, {
      label: "task-started",
      fields: {
        subtype: "task_started",
        task_id: taskId,
        tool_use_id: toolUseId,
        description: SUBAGENT_DESCRIPTION,
        subagent_type: SUBAGENT_TYPE,
        is_backgrounded: true,
        spawn_depth: 1,
        task_type: "local_agent",
        prompt: SUBAGENT_PROMPT,
      },
    }),
    claudeToolResult(context, launch),
    claudeFinishStep(16_992, 2),
    FixtureStep.Pause({ duration: FIXTURE_ACTIVITY_PAUSE }),
    subagentMessage(context, {
      label: "subagent-tool-use",
      fields: {
        type: "assistant",
        message: {
          model: RESOLVED_SUBAGENT_MODEL,
          type: "message",
          role: "assistant",
          content: [
            {
              type: "tool_use",
              id: subagentToolUseId,
              name: "Bash",
              input: { command: SUBAGENT_COMMAND },
            },
          ],
          stop_reason: null,
        },
      },
    }),
    claudeSystemEvent(context, {
      label: "task-progress",
      fields: {
        subtype: "task_progress",
        task_id: taskId,
        tool_use_id: toolUseId,
        description: "Running ls -A /reintersect/sandbox",
        subagent_type: SUBAGENT_TYPE,
        usage: { total_tokens: 8520, tool_uses: 1, duration_ms: 1258 },
        last_tool_name: "Bash",
      },
    }),
    FixtureStep.Pause({ duration: FIXTURE_ACTIVITY_PAUSE }),
    subagentMessage(context, {
      label: "subagent-tool-result",
      fields: {
        type: "user",
        message: {
          role: "user",
          content: [
            {
              tool_use_id: subagentToolUseId,
              type: "tool_result",
              content: ".reintersect\n.reintersect-attachments\nrepositories\ncount: 3",
              is_error: false,
            },
          ],
        },
      },
    }),
    subagentMessage(context, {
      label: "subagent-text",
      fields: {
        type: "assistant",
        message: {
          model: RESOLVED_SUBAGENT_MODEL,
          type: "message",
          role: "assistant",
          content: [{ type: "text", text: SUBAGENT_SUMMARY }],
          stop_reason: null,
        },
      },
    }),
    claudeSystemEvent(context, {
      label: "tasks-finished",
      fields: { subtype: "background_tasks_changed", tasks: [] },
    }),
    claudeSystemEvent(context, {
      label: "task-updated",
      fields: {
        subtype: "task_updated",
        task_id: taskId,
        patch: { status: "completed", end_time: 1_790_787_028_603 },
      },
    }),
    claudeSystemEvent(context, {
      label: "task-notification",
      fields: {
        subtype: "task_notification",
        task_id: taskId,
        tool_use_id: toolUseId,
        status: "completed",
        output_file: claudeOutputFile(context, taskId),
        summary: SUBAGENT_SUMMARY,
        usage: { total_tokens: 9380, tool_uses: 1, duration_ms: 2468 },
      },
    }),
    FixtureStep.Text({
      id: claudeTextId(context, 1),
      text: "The subagent counted three entries in the workspace: `.reintersect`, `.reintersect-attachments` and `repositories`.",
    }),
    claudeMessageStop(context, "summary"),
    claudeFinishStep(18_081, 117),
    claudeFinish(context),
  ];
};

const backgroundLaunch = (context: FixtureScriptContext) => ({
  index: 1,
  toolName: "bash",
  nativeName: "Bash",
  input: {
    command: BACKGROUND_COMMAND,
    description: BACKGROUND_DESCRIPTION,
    run_in_background: true,
  },
  result: { ...claudeBashResult(""), backgroundTaskId: backgroundTaskId(context) },
  streamed: false,
});

const backgroundOutputRead = (context: FixtureScriptContext) => ({
  index: 2,
  toolName: "read",
  nativeName: "Read",
  input: { file_path: claudeOutputFile(context, backgroundTaskId(context)) },
  result: {
    type: "text",
    file: {
      filePath: claudeOutputFile(context, backgroundTaskId(context)),
      content: "tick 1\n",
      numLines: 2,
      startLine: 1,
      totalLines: 2,
    },
  },
  streamed: false,
});

export const claudeBackgroundCommand: FixtureScript = (context) => {
  const taskId = backgroundTaskId(context);
  const launch = backgroundLaunch(context);

  return [
    streamStart(context),
    ...claudeToolCall(context, launch),
    claudeSystemEvent(context, {
      label: "tasks-started",
      fields: {
        subtype: "background_tasks_changed",
        tasks: [{ task_id: taskId, task_type: "local_bash", description: BACKGROUND_DESCRIPTION }],
      },
    }),
    claudeSystemEvent(context, {
      label: "task-started",
      fields: {
        subtype: "task_started",
        task_id: taskId,
        tool_use_id: claudeToolCallId(context, launch.index),
        description: BACKGROUND_DESCRIPTION,
        is_backgrounded: true,
        task_type: "local_bash",
      },
    }),
    claudeToolResult(context, launch),
    claudeFinishStep(16_992, 2),
    FixtureStep.Pause({ duration: FIXTURE_ACTIVITY_PAUSE }),
    ...claudeToolStep(context, backgroundOutputRead(context)),
    FixtureStep.Text({
      id: claudeTextId(context, 1),
      text: "The tick loop is running in the background and has printed `tick 1` so far.",
    }),
    claudeMessageStop(context, "summary"),
    claudeFinishStep(18_081, 117),
    claudeFinish(context),
  ];
};

const monitorLaunch = (context: FixtureScriptContext) => ({
  index: 1,
  toolName: "Monitor",
  nativeName: "Monitor",
  input: { description: MONITOR_DESCRIPTION, command: MONITOR_COMMAND, timeout_ms: 300_000 },
  result: { taskId: monitorTaskId(context) },
  streamed: false,
});

const harnessWait = (fields: Readonly<Record<string, unknown>>) =>
  claudeRaw({ type: "reintersect_harness_wait", ...fields });

export const claudeMonitor: FixtureScript = (context) => {
  const taskId = monitorTaskId(context);
  const launch = monitorLaunch(context);
  const toolUseId = claudeToolCallId(context, launch.index);
  const monitorTask = {
    task_id: taskId,
    task_type: "local_bash",
    description: MONITOR_DESCRIPTION,
  };

  return [
    streamStart(context),
    ...claudeToolCall(context, launch),
    claudeSystemEvent(context, {
      label: "tasks-started",
      fields: { subtype: "background_tasks_changed", tasks: [monitorTask] },
    }),
    claudeSystemEvent(context, {
      label: "task-started",
      fields: {
        subtype: "task_started",
        task_id: taskId,
        tool_use_id: toolUseId,
        description: MONITOR_DESCRIPTION,
        is_backgrounded: true,
        task_type: "local_bash",
      },
    }),
    claudeToolResult(context, launch),
    FixtureStep.Text({
      id: claudeTextId(context, 1),
      text: "I'm watching the tick loop and will report back when it finishes.",
    }),
    claudeMessageStop(context, "watching"),
    claudeFinishStep(16_992, 24),
    harnessWait({
      state: "waiting",
      tasks: [{ taskId, toolUseId, kind: "monitor", description: MONITOR_DESCRIPTION }],
    }),
    FixtureStep.Pause({ duration: FIXTURE_ACTIVITY_PAUSE }),
    claudeSystemEvent(context, {
      label: "tasks-finished",
      fields: { subtype: "background_tasks_changed", tasks: [] },
    }),
    claudeSystemEvent(context, {
      label: "task-updated",
      fields: { subtype: "task_updated", task_id: taskId, patch: { status: "completed" } },
    }),
    claudeSystemEvent(context, {
      label: "task-notification",
      fields: {
        subtype: "task_notification",
        task_id: taskId,
        tool_use_id: toolUseId,
        status: "completed",
        output_file: claudeOutputFile(context, taskId),
        summary: "tick 8",
      },
    }),
    harnessWait({ state: "resumed", tasks: [] }),
    FixtureStep.Text({
      id: claudeTextId(context, 2),
      text: "The tick loop finished at `tick 8`.",
    }),
    claudeMessageStop(context, "summary"),
    claudeFinishStep(18_081, 117),
    harnessWait({ state: "done", tasks: [], reason: "settled" }),
    claudeFinish(context),
  ];
};
