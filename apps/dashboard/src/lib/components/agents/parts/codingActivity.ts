import type { AllParts } from "$lib/components/agents/parts/types";
import type { FileChangeEntry } from "./codingFileChanges";
import {
  type CodingToolName as ActiveCodingToolName,
  CODING_TOOL_NAMES,
  RETIRED_CODING_TOOL_NAMES,
  type RetiredCodingToolName,
} from "@reintersect/background-jobs/ai/codingToolNames";
import { m } from "@reintersect/copy/messages";
import { decodeRepositorySetupProgress } from "@reintersect/effect/schema";
import { Option } from "effect";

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

export interface FileChangeOutput {
  changes: FileChangeEntry[];
  summary: string;
}

export interface PublishedFile {
  attachmentId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
}

export type CommandStatus =
  | "queued"
  | "running"
  | "completed"
  | "failed"
  | "cancelled"
  | "timedOut"
  | "lost"
  | "outputLimitExceeded";

export interface CommandOutputChunk {
  cursor: number;
  stream: "Stdout" | "Stderr";
  content: string;
}

export interface CommandOutput {
  commandId: string;
  command: string;
  cwd?: string;
  status: CommandStatus;
  startedAt: string;
  finishedAt?: string;
  exitCode?: number;
  output?: string;
  outputChunks?: CommandOutputChunk[];
  totalBytes?: number;
  totalLines?: number;
  head?: string;
  tail?: string;
  diagnostic?: string;
  keyLines?: string[];
  omittedBytes?: number;
  omittedLines?: number;
  modelOutputTruncated?: boolean;
  detached?: boolean;
}

export interface CommitFile {
  path: string;
  status: FileChangeStatus;
  additions: number;
  deletions: number;
  previousPath?: string;
  binary: boolean;
}

export interface CommitAuthor {
  name: string;
  email: string;
  login?: string;
  avatarUrl?: string;
}

export interface GithubAuthor {
  login: string;
  name: string;
  avatarUrl?: string;
}

export interface CommitOutput {
  repository: string;
  sha: string;
  message: string;
  filesChanged: number;
  additions: number;
  deletions: number;
  author: CommitAuthor;
  committedAt: string;
  files: CommitFile[];
  filesTruncated: boolean;
  hookOutput?: string;
  hookOutputTruncated?: boolean;
}

export interface PullRequestOutput {
  repository: string;
  number: number;
  title: string;
  url: string;
  draft: boolean;
  state?: "open" | "closed" | "merged";
  branch: string;
  author?: GithubAuthor;
  status?: "created" | "updated" | "recreated";
  previousNumber?: number;
}

export interface PullRequestStatusOutput {
  repository: string;
  number: number;
  title: string;
  url: string;
  state: "open" | "closed" | "merged";
  draft: boolean;
  branch: string;
  author?: GithubAuthor;
  localHeadPublished: boolean;
  ownPullRequest?: boolean;
  mergeable?: boolean;
  mergeableState?: string;
  checks: {
    available: boolean;
    total: number;
    success: number;
    failure: number;
    pending: number;
    failing: Array<{
      name: string;
      conclusion: string;
      detailsUrl?: string;
      summary?: string;
      annotations?: Array<{
        path: string;
        startLine: number;
        endLine: number;
        level: string;
        message: string;
      }>;
    }>;
  };
  reviews: {
    approved: number;
    changesRequested: number;
    commented: number;
    latest: Array<{
      author: string;
      state: string;
      submittedAt?: string;
      body?: string;
      url?: string;
    }>;
  };
  reviewComments: {
    count: number;
    truncated: boolean;
    latest?: Array<{
      id: number;
      author: string;
      path: string;
      line?: number;
      body: string;
      inReplyToId?: number;
      url: string;
      createdAt: string;
    }>;
  };
}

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
  durationMilliseconds: number;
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
  setup: RepositorySetupOutput | undefined;
  settled: boolean;
  task: AgentTaskRow | undefined;
}

export const resolveRepositorySetup = ({
  setup,
  settled,
  task,
}: ResolveRepositorySetupOptions): ResolvedRepositorySetup | undefined => {
  if (!setup) return;
  if (!settled || setup.state === "completed") return { ...setup };
  if (!task) return;

  const state = SETUP_TASK_STATES[task.state];
  const running = state === "running";
  const progress = decodeRepositorySetupProgress(task.summary);
  const steps = progress.pipe(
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
    steps,
    warnings: [...setup.warnings],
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

export const getCodingToolError = (part: CodingToolPart): CodingToolError | undefined => {
  if (part.state !== "output-error" || !part.errorText) return;

  const start = part.errorText.indexOf("{");
  const end = part.errorText.lastIndexOf("}");
  if (start < 0 || end < start) return;

  try {
    const parsed = JSON.parse(part.errorText.slice(start, end + 1)) as unknown;
    if (!(isRecord(parsed) && isRecord(parsed.error))) return;
    if (typeof parsed.error.code !== "string" || typeof parsed.error.message !== "string") return;

    return parsed.error as unknown as CodingToolError;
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

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const stringField = (value: unknown, field: string) => {
  if (!isRecord(value)) return;

  const fieldValue = value[field];

  return typeof fieldValue === "string" ? fieldValue : undefined;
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

export const getFileChangeOutput = (part: CodingToolPart): FileChangeOutput | undefined => {
  if (part.state !== "output-available" || !isRecord(part.output)) return;
  if (!Array.isArray(part.output.changes) || typeof part.output.summary !== "string") return;

  return part.output as unknown as FileChangeOutput;
};

export const getPublishedFiles = (part: CodingToolPart): PublishedFile[] | undefined => {
  if (part.state !== "output-available" || !isRecord(part.output)) return;
  if (!Array.isArray(part.output.files)) return;

  return part.output.files as unknown as PublishedFile[];
};

export const getCommandOutput = (part: CodingToolPart): CommandOutput | undefined => {
  if (part.state !== "output-available" || !isRecord(part.output)) return;
  if (typeof part.output.commandId !== "string" || typeof part.output.command !== "string") return;
  if (typeof part.output.status !== "string" || typeof part.output.startedAt !== "string") return;

  return part.output as unknown as CommandOutput;
};

export const getTasksOutput = (part: CodingToolPart): { allDone: boolean } | undefined => {
  if (part.state !== "output-available" || !isRecord(part.output)) return;
  if (!Array.isArray(part.output.tasks) || typeof part.output.allDone !== "boolean") return;

  return part.output as unknown as { allDone: boolean };
};

export const getStartedPreviews = (part: CodingToolPart): ReadonlyArray<unknown> | undefined => {
  if (part.state !== "output-available" || !isRecord(part.output)) return;
  if (!Array.isArray(part.output.previews)) return;

  return part.output.previews;
};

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

export const getCommitOutput = (part: CodingToolPart): CommitOutput | undefined => {
  if (part.state !== "output-available" || !isRecord(part.output)) return;
  if (typeof part.output.repository !== "string" || typeof part.output.sha !== "string") return;
  if (typeof part.output.message !== "string") return;

  return part.output as unknown as CommitOutput;
};

export const getPullRequestOutput = (part: CodingToolPart): PullRequestOutput | undefined => {
  if (part.state !== "output-available" || !isRecord(part.output)) return;
  const output = isRecord(part.output.pullRequest) ? part.output.pullRequest : part.output;
  if (typeof output.repository !== "string" || typeof output.url !== "string") return;
  if (typeof output.number !== "number" || typeof output.title !== "string") return;

  return output as unknown as PullRequestOutput;
};

export const getPullRequestStatusOutput = (
  part: CodingToolPart,
): PullRequestStatusOutput | undefined => {
  if (part.state !== "output-available" || !isRecord(part.output)) return;
  if (!(isRecord(part.output.checks) && isRecord(part.output.reviews))) return;
  if (typeof part.output.number !== "number" || typeof part.output.url !== "string") return;

  return part.output as unknown as PullRequestStatusOutput;
};

export const describePullRequestChecks = ({ checks }: PullRequestStatusOutput) => {
  const { available, total, failure, pending } = checks;

  if (!available) return m.agents_activity_coding_checks_unavailable();
  if (total === 0) return m.agents_activity_coding_checks_none();
  if (total === 1 && failure > 0) return m.agents_activity_coding_check_failed();
  if (total === 1 && pending > 0) return m.agents_activity_coding_check_running();
  if (total === 1) return m.agents_activity_coding_check_passed();
  if (failure > 0) return m.agents_activity_coding_checks_failed({ failure, total });
  if (pending > 0) return m.agents_activity_coding_checks_running({ pending, total });

  return m.agents_activity_coding_checks_passed({ total });
};

export const describePullRequestReviews = ({ reviews }: PullRequestStatusOutput) => {
  const sentences = [
    reviews.changesRequested > 0
      ? m.agents_activity_coding_reviewers_requested_changes({ count: reviews.changesRequested })
      : undefined,
    reviews.approved > 0
      ? m.agents_activity_coding_reviewers_approved({ count: reviews.approved })
      : undefined,
    reviews.commented > 0
      ? m.agents_activity_coding_reviewers_commented({ count: reviews.commented })
      : undefined,
  ].filter((sentence) => sentence !== undefined);

  return sentences.length === 0 ? m.agents_activity_coding_reviews_none() : sentences.join(" ");
};

export const getOpenedRepositoryOutput = (
  part: CodingToolPart,
): OpenedRepositoryOutput | undefined => {
  if (part.state !== "output-available" || !isRecord(part.output)) return;
  if (typeof part.output.repositoryId !== "string" || typeof part.output.fullName !== "string") {
    return;
  }

  return part.output as unknown as OpenedRepositoryOutput;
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
