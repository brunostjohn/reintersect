import type { DeepPartial } from "ai";
import type { AllParts } from "$lib/components/agents/parts/types";
import type { CommandOutput, CommandStatus } from "./codingOutput";
import {
  type CodingToolName as ActiveCodingToolName,
  CODING_TOOL_NAMES,
  RETIRED_CODING_TOOL_NAMES,
  type RetiredCodingToolName,
} from "@reintersect/background-jobs/ai/codingToolNames";
import { m } from "@reintersect/copy/messages";
import { decodeRepositorySetupProgress } from "@reintersect/effect/schema";
import { Option } from "effect";
import { getCommandOutput, isRecord, stringField } from "./codingOutput";

export * from "./codingOutput";
export { CODING_TOOL_NAMES, RETIRED_CODING_TOOL_NAMES, type RetiredCodingToolName };

export const PSEUDO_CODING_TOOL_NAMES = ["WriteFile"] as const;

export type PseudoCodingToolName = (typeof PSEUDO_CODING_TOOL_NAMES)[number];

export type CodingToolName = ActiveCodingToolName | RetiredCodingToolName | PseudoCodingToolName;
export type CodingToolState =
  | "input-streaming"
  | "input-available"
  | "approval-requested"
  | "approval-responded"
  | "output-available"
  | "output-error"
  | "output-denied";

export interface CodingToolPartShape {
  type: `tool-${CodingToolName}`;
  state: CodingToolState;
  toolCallId: string;
  input?: unknown;
  output?: unknown;
  errorText?: string;
  preliminary?: boolean;
  stopped?: boolean;
}

export type CodingToolPart = CodingToolPartShape;

export type FileChangeStatus = "created" | "modified" | "deleted" | "renamed";

export interface RepositorySetupStep {
  command: string;
  output: string;
  state?: "running" | "completed" | "failed";
  durationMilliseconds?: number;
}

export interface RepositorySetupOutput {
  taskId: string;
  state: "running" | "completed";
  durationMilliseconds: number;
  steps: RepositorySetupStep[];
  warnings: string[];
}

export interface OpenedRepositoryOutput {
  repositoryId: string;
  fullName: string;
  defaultBranch: string;
  branch: string;
  workDir: string;
  setup?: RepositorySetupOutput;
}

const TOOL_VERSION_CHECK = /^command -v '([^']+)'[^&|;]*&& \1 --version$/u;

export const visibleSetupSteps = (steps: ReadonlyArray<RepositorySetupStep>) =>
  steps.filter(({ command, state }) => state === "failed" || !TOOL_VERSION_CHECK.test(command));

export type RepositorySetupState = "running" | "completed" | "failed" | "cancelled" | "lost";

export type AgentTaskState = "Running" | "Completed" | "Failed" | "Cancelled" | "Lost";

export interface AgentTaskRow {
  id: string;
  state: AgentTaskState;
  summary?: string | null;
  startedAt: number;
  finishedAt?: number | null;
}

export interface ResolvedRepositorySetup {
  taskId: string;
  state: RepositorySetupState;
  durationMilliseconds?: number;
  startedAtMs?: number;
  steps: RepositorySetupStep[];
  warnings: string[];
  message?: string;
}

const SETUP_TASK_STATES = {
  Running: "running",
  Completed: "completed",
  Failed: "failed",
  Cancelled: "cancelled",
  Lost: "lost",
} as const satisfies Record<AgentTaskState, RepositorySetupState>;

export interface ResolveRepositorySetupOptions {
  setup: DeepPartial<RepositorySetupOutput> | undefined;
  settled: boolean;
  task: AgentTaskRow | undefined;
}

export const resolveRepositorySetup = ({
  setup,
  settled,
  task,
}: ResolveRepositorySetupOptions): ResolvedRepositorySetup | undefined => {
  if (!(setup?.taskId && setup.state)) return;

  const steps = (setup.steps ?? []).flatMap((step) =>
    step?.command === undefined
      ? []
      : [{ ...step, command: step.command, output: step.output ?? "" }],
  );
  const warnings = (setup.warnings ?? []).filter((warning) => warning !== undefined);

  if (!settled || setup.state === "completed") {
    return {
      ...setup,
      taskId: setup.taskId,
      state: setup.state,
      durationMilliseconds: setup.durationMilliseconds,
      steps,
      warnings,
    };
  }
  if (!task) return;

  const state = SETUP_TASK_STATES[task.state];
  const running = state === "running";
  const progress = decodeRepositorySetupProgress(task.summary);
  const reportedSteps = progress.pipe(
    Option.map(({ steps: reported }) =>
      reported.map(({ command, state: stepState, durationMilliseconds }) => ({
        command,
        output: "",
        state: stepState,
        durationMilliseconds,
      })),
    ),
    Option.getOrElse((): RepositorySetupStep[] => []),
  );
  const elapsed = progress.pipe(
    Option.map(({ durationMilliseconds }) => durationMilliseconds),
    Option.getOrElse(() => 0),
  );
  const message = Option.isSome(progress) ? undefined : (task.summary ?? undefined);

  return {
    taskId: setup.taskId,
    state,
    durationMilliseconds: running
      ? elapsed
      : Math.max(0, (task.finishedAt ?? task.startedAt) - task.startedAt),
    ...(running ? { startedAtMs: task.startedAt } : {}),
    steps: reportedSteps,
    warnings,
    ...(running || message === undefined ? {} : { message }),
  };
};

export interface CodingToolError {
  code: string;
  message: string;
  path?: string;
  expectedHash?: string;
  currentHash?: string;
  matchCount?: number;
  matchingLineRanges?: Array<{ startLine: number; endLine: number }>;
  editIndex?: number;
  similarPaths?: string[];
  acceptedForms?: string[];
  context?: string;
  suggestedRecovery?: string;
  correlationId?: string;
}

export const getCodingToolError = (part: CodingToolPart) => {
  if (part.state !== "output-error" || !part.errorText) return;

  const start = part.errorText.indexOf("{");
  const end = part.errorText.lastIndexOf("}");
  if (start < 0 || end < start) return;

  try {
    const parsed = JSON.parse(part.errorText.slice(start, end + 1)) as unknown;
    if (!(isRecord(parsed) && isRecord(parsed.error))) return;
    if (typeof parsed.error.code !== "string" || typeof parsed.error.message !== "string") return;

    const error = parsed.error as DeepPartial<CodingToolError>;

    return {
      ...error,
      code: parsed.error.code,
      message: parsed.error.message,
      similarPaths: error.similarPaths?.filter((path) => path !== undefined),
      acceptedForms: error.acceptedForms?.filter((form) => form !== undefined),
    };
  } catch {
    return;
  }
};

const CODING_TOOL_NAME_SET = new Set<string>([
  ...CODING_TOOL_NAMES,
  ...RETIRED_CODING_TOOL_NAMES,
  ...PSEUDO_CODING_TOOL_NAMES,
]);

export const getCodingToolPart = (
  part: { type: string } | undefined,
): CodingToolPart | undefined => {
  if (!part?.type.startsWith("tool-")) return;

  const name = part.type.slice("tool-".length);

  return CODING_TOOL_NAME_SET.has(name) ? (part as CodingToolPartShape) : undefined;
};

export const getCodingToolName = (part: CodingToolPart) =>
  part.type.slice("tool-".length) as CodingToolName;

export const isHiddenCodingTool = (part: CodingToolPart) => {
  const name = getCodingToolName(part);

  return (
    name === "ListRepositories" ||
    name === "CheckCommand" ||
    name === "CheckTasks" ||
    name === "ReadCommandOutput" ||
    name === "SendCommandInput" ||
    name === "StopCommand"
  );
};

export const getInputPath = (part: CodingToolPart) =>
  stringField(part.input, "path") ?? stringField(part.input, "filePath");

const ATTACHMENT_MOUNT_PREFIX = "/mnt/reintersect-attachments/";

const ATTACHMENT_FILE_ID_PREFIX = /^[a-z][a-z0-9]{23,31}-/u;

const SANDBOX_DISPLAY_PREFIX = "/reintersect/sandbox/";

const SANDBOX_REPOSITORIES_PREFIX = `${SANDBOX_DISPLAY_PREFIX}repositories/`;

const shortenedPath = (path: string, remainder: string) => (remainder === "" ? path : remainder);

export const displayPath = (path: string) => {
  if (path.startsWith(SANDBOX_REPOSITORIES_PREFIX)) {
    const withinRepository = path.slice(SANDBOX_REPOSITORIES_PREFIX.length).split("/").slice(1);

    return shortenedPath(path, withinRepository.join("/"));
  }
  if (path.startsWith(SANDBOX_DISPLAY_PREFIX)) {
    return shortenedPath(path, path.slice(SANDBOX_DISPLAY_PREFIX.length));
  }
  if (!path.startsWith(ATTACHMENT_MOUNT_PREFIX)) return path;

  const name = path.split("/").at(-1) ?? "";

  return name === "" ? path : name.replace(ATTACHMENT_FILE_ID_PREFIX, "");
};

export const displayInputPath = (part: CodingToolPart) => {
  const path = getInputPath(part);

  return path === undefined ? undefined : displayPath(path);
};

export const getInputQuery = (part: CodingToolPart) =>
  stringField(part.input, "query") ?? stringField(part.input, "pattern");

export const getOutputStatus = (part: CodingToolPart) => stringField(part.output, "status");

export const getOutputBranch = (part: CodingToolPart) => stringField(part.output, "branch");

export const isCommandRunning = (status: CommandStatus) =>
  status === "queued" || status === "running";

export const resolveCommandOutput = (
  initial: CommandOutput | undefined,
  live: CommandOutput | undefined,
) => {
  if (!initial) return;
  if (!(live && isCommandRunning(initial.status))) return initial;

  return { ...initial, ...live };
};

export const isOngoingCodingCommand = (part: AllParts | CodingToolPartShape) => {
  const codingPart = getCodingToolPart(part);

  if (!codingPart) return false;

  const name = getCodingToolName(codingPart);

  if (name !== "RunCommand" && name !== "StartCommand" && name !== "RunCode") return false;

  const output = getCommandOutput(codingPart);

  return output !== undefined && isCommandRunning(output.status);
};

export interface CommandStatusPresentation {
  label: string;
  tone: "muted" | "destructive" | "amber" | "success";
}

export const getCommandStatusPresentation = (
  output: CommandOutput,
): CommandStatusPresentation | undefined => {
  switch (output.status) {
    case "completed":
      return output.exitCode === undefined || output.exitCode === 0
        ? { label: m.agents_activity_command_status_succeeded(), tone: "success" }
        : {
            label: m.agents_activity_command_status_exited({ exitCode: output.exitCode }),
            tone: "muted",
          };
    case "failed":
      return {
        label:
          output.exitCode === undefined
            ? m.common_status_failed()
            : m.agents_activity_command_status_exited({ exitCode: output.exitCode }),
        tone: "destructive",
      };
    case "cancelled":
      return { label: m.agents_activity_command_status_stopped(), tone: "muted" };
    case "timedOut":
      return { label: m.common_status_timed_out(), tone: "muted" };
    case "lost":
      return { label: m.agents_activity_command_status_lost(), tone: "muted" };
    case "outputLimitExceeded":
      return { label: m.agents_activity_command_status_output_limit(), tone: "amber" };
    case "queued":
    case "running":
      return undefined;
  }
};

export const formatElapsed = (elapsedMs: number) => {
  const totalSeconds = Math.max(0, Math.floor(elapsedMs / 1000));

  if (totalSeconds < 60) return m.common_time_seconds_compact({ seconds: totalSeconds });

  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  return seconds === 0
    ? m.common_time_minutes_compact({ minutes })
    : m.common_time_minutes_seconds_compact({ minutes, seconds });
};
