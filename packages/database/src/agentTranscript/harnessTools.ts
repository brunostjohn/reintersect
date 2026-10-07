import type { HarnessPartShape } from "#agentTranscript/types";
import { Option, Schema } from "effect";

const TOOL_PART_PREFIX = "tool-";

export const DYNAMIC_TOOL_PART_TYPE = "dynamic-tool";

export const HARNESS_CHAIN_TOOL_NAMES = [
  "read",
  "write",
  "edit",
  "bash",
  "glob",
  "grep",
  "webSearch",
  "Agent",
  "Task",
  "SendMessage",
  "send_input",
  "wait_agent",
  "close_agent",
  "resume_agent",
  "WebFetch",
  "Skill",
  "NotebookEdit",
  "ExitPlanMode",
  "Monitor",
  "TaskList",
  "TaskCreate",
  "TaskGet",
  "TaskUpdate",
  "LSP",
  "apply_patch",
  "update_plan",
  "view_image",
] as const;

export type HarnessChainToolName = (typeof HARNESS_CHAIN_TOOL_NAMES)[number];

export const HARNESS_QUIET_TOOL_NAMES = [
  "ToolSearch",
  "TaskOutput",
  "TaskStop",
  "EnterPlanMode",
  "ListMcpResources",
  "ListMcpResourcesTool",
  "ReadMcpResource",
  "ReadMcpResourceTool",
  "ReadMcpResourceDirTool",
  "RefreshMcpTools",
  "WaitForMcpServers",
] as const;

export type HarnessQuietToolName = (typeof HARNESS_QUIET_TOOL_NAMES)[number];

const HARNESS_CHAIN_TOOL_NAME_SET: ReadonlySet<string> = new Set(HARNESS_CHAIN_TOOL_NAMES);

const HARNESS_QUIET_TOOL_NAME_SET: ReadonlySet<string> = new Set(HARNESS_QUIET_TOOL_NAMES);

const INPUT_DEPENDENT_TOOL_NAMES: ReadonlySet<string> = new Set(["read", "fileChange"]);

const TASK_LIST_TOOL_NAMES: ReadonlySet<string> = new Set([
  "TaskList",
  "TaskCreate",
  "TaskGet",
  "TaskUpdate",
] satisfies HarnessChainToolName[]);

const PLAN_TOOL_NAME = "update_plan" satisfies HarnessChainToolName;

const READ_TOOL_NAME = "read";

const UNSETTLED_STATES: ReadonlySet<string> = new Set(["input-streaming", "input-available"]);

const OWN_OUTPUT_FILE = /^\/tmp\/claude-[^/]+\/.+\/(?:tasks\/[^/]+\.output|tool-results\/[^/]+)$/u;

const ReadInput = Schema.Struct({ file_path: Schema.String });

const TodoStatus = Schema.Literal("pending", "in_progress", "completed");

const PlanInput = Schema.Struct({
  explanation: Schema.optional(Schema.String),
  plan: Schema.Array(Schema.Struct({ step: Schema.String, status: TodoStatus })),
});

const TaskListOutput = Schema.Struct({
  tasks: Schema.Array(
    Schema.Struct({
      subject: Schema.String,
      status: Schema.Union(TodoStatus, Schema.Literal("deleted")),
      activeForm: Schema.optional(Schema.String),
    }),
  ),
});

export const isDynamicToolPart = <Part extends { readonly type: string }>(
  part: Part,
): part is Extract<Part, { type: typeof DYNAMIC_TOOL_PART_TYPE }> =>
  part.type === DYNAMIC_TOOL_PART_TYPE;

export const harnessToolName = (part: HarnessPartShape) =>
  part.type === DYNAMIC_TOOL_PART_TYPE
    ? Option.fromNullable(part.toolName)
    : Option.liftPredicate(part.type, (type) => type.startsWith(TOOL_PART_PREFIX)).pipe(
        Option.map((type) => type.slice(TOOL_PART_PREFIX.length)),
      );

export const readsOwnOutput = (input: unknown) =>
  Option.exists(Schema.decodeUnknownOption(ReadInput)(input), ({ file_path }) =>
    OWN_OUTPUT_FILE.test(file_path),
  );

const isQuietTool = (name: string, input: unknown) =>
  HARNESS_QUIET_TOOL_NAME_SET.has(name) || (name === READ_TOOL_NAME && readsOwnOutput(input));

export const isQuietHarnessPart = (part: HarnessPartShape) =>
  Option.exists(harnessToolName(part), (name) => isQuietTool(name, part.input));

const awaitsInput = (name: string, part: HarnessPartShape) =>
  part.state === "input-streaming" && INPUT_DEPENDENT_TOOL_NAMES.has(name);

const isHarnessStep = (name: string, part: HarnessPartShape) =>
  part.type === DYNAMIC_TOOL_PART_TYPE ||
  HARNESS_CHAIN_TOOL_NAME_SET.has(name) ||
  part.providerExecuted === true;

const carriesTaskList = (part: HarnessPartShape) =>
  part.state === "output-available" && Schema.is(TaskListOutput)(part.output);

const carriesPlan = (part: HarnessPartShape) =>
  Schema.is(PlanInput)(part.input) || !UNSETTLED_STATES.has(part.state ?? "");

const isShownHarnessTool = (name: string, part: HarnessPartShape) => {
  if (TASK_LIST_TOOL_NAMES.has(name)) return carriesTaskList(part);
  if (name === PLAN_TOOL_NAME) return carriesPlan(part);

  return !(isQuietTool(name, part.input) || awaitsInput(name, part)) && isHarnessStep(name, part);
};

export const isHarnessChainPart = (part: HarnessPartShape) =>
  Option.exists(harnessToolName(part), (name) => isShownHarnessTool(name, part));
