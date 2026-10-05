import type { DeepPartial } from "ai";
import type { CodingToolPart, FileChangeStatus, OpenedRepositoryOutput } from "./codingActivity";
import type { FileChangeEntry } from "./codingFileChanges";
import { m } from "@reintersect/copy/messages";
import { Schema } from "effect";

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

export type StreamedCommitOutput = DeepPartial<CommitOutput> &
  Pick<CommitOutput, "repository" | "sha" | "message">;

export type StreamedPullRequestOutput = DeepPartial<PullRequestOutput> &
  Pick<PullRequestOutput, "repository" | "number" | "title" | "url">;

export type StreamedPullRequestStatusOutput = DeepPartial<PullRequestStatusOutput> &
  Pick<PullRequestStatusOutput, "number" | "url">;

export type StreamedOpenedRepositoryOutput = DeepPartial<OpenedRepositoryOutput> &
  Pick<OpenedRepositoryOutput, "repositoryId" | "fullName">;

const COMMAND_CHUNK = Schema.Struct({
  cursor: Schema.Number,
  stream: Schema.Literal("Stdout", "Stderr"),
  content: Schema.String,
});

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const stringField = (value: unknown, field: string) => {
  if (!isRecord(value)) return;

  const fieldValue = value[field];

  return typeof fieldValue === "string" ? fieldValue : undefined;
};

export const getFileChangeOutput = (part: CodingToolPart): FileChangeOutput | undefined => {
  if (part.state !== "output-available" || !isRecord(part.output)) return;
  if (!Array.isArray(part.output.changes) || typeof part.output.summary !== "string") return;

  const output = part.output as DeepPartial<FileChangeOutput>;

  return {
    summary: part.output.summary,
    changes: (output.changes ?? []).filter(
      (change): change is FileChangeEntry =>
        change?.path !== undefined && change.status !== undefined,
    ),
  };
};

export const getPublishedFiles = (part: CodingToolPart) => {
  if (part.state !== "output-available" || !isRecord(part.output)) return;
  if (!Array.isArray(part.output.files)) return;

  return (part.output.files as DeepPartial<PublishedFile[]>).filter((file) => file !== undefined);
};

export const getCommandOutput = (part: CodingToolPart): CommandOutput | undefined => {
  if (part.state !== "output-available" || !isRecord(part.output)) return;
  if (typeof part.output.commandId !== "string" || typeof part.output.command !== "string") return;
  if (
    !Schema.is(
      Schema.Literal(
        "queued",
        "running",
        "completed",
        "failed",
        "cancelled",
        "timedOut",
        "lost",
        "outputLimitExceeded",
      ),
    )(part.output.status) ||
    typeof part.output.startedAt !== "string"
  )
    return;

  const { outputChunks, keyLines, ...output } = part.output as DeepPartial<CommandOutput>;

  return {
    ...output,
    commandId: part.output.commandId,
    command: part.output.command,
    status: part.output.status,
    startedAt: part.output.startedAt,
    ...(outputChunks === undefined
      ? {}
      : { outputChunks: outputChunks.filter(Schema.is(COMMAND_CHUNK)) }),
    ...(keyLines === undefined ? {} : { keyLines: keyLines.filter((line) => line !== undefined) }),
  };
};

export const getTasksOutput = (part: CodingToolPart): { allDone: boolean } | undefined => {
  if (part.state !== "output-available" || !isRecord(part.output)) return;
  if (!Array.isArray(part.output.tasks) || typeof part.output.allDone !== "boolean") return;

  return { allDone: part.output.allDone };
};

export const getStartedPreviews = (part: CodingToolPart): ReadonlyArray<unknown> | undefined => {
  if (part.state !== "output-available" || !isRecord(part.output)) return;
  if (!Array.isArray(part.output.previews)) return;

  return part.output.previews;
};

export const getCommitOutput = (part: CodingToolPart): StreamedCommitOutput | undefined => {
  if (part.state !== "output-available" || !isRecord(part.output)) return;
  if (typeof part.output.repository !== "string" || typeof part.output.sha !== "string") return;
  if (typeof part.output.message !== "string") return;

  return part.output as StreamedCommitOutput;
};

export const getPullRequestOutput = (
  part: CodingToolPart,
): StreamedPullRequestOutput | undefined => {
  if (part.state !== "output-available" || !isRecord(part.output)) return;
  const output = isRecord(part.output.pullRequest) ? part.output.pullRequest : part.output;
  if (typeof output.repository !== "string" || typeof output.url !== "string") return;
  if (typeof output.number !== "number" || typeof output.title !== "string") return;

  return output as StreamedPullRequestOutput;
};

export const getPullRequestStatusOutput = (
  part: CodingToolPart,
): StreamedPullRequestStatusOutput | undefined => {
  if (part.state !== "output-available" || !isRecord(part.output)) return;
  if (!(isRecord(part.output.checks) && isRecord(part.output.reviews))) return;
  if (typeof part.output.number !== "number" || typeof part.output.url !== "string") return;

  return part.output as StreamedPullRequestStatusOutput;
};

export const describePullRequestChecks = ({ checks }: StreamedPullRequestStatusOutput) => {
  if (!checks) return "";

  const { available, total, failure, pending } = checks;

  if (available === undefined) return "";
  if (!available) return m.agents_activity_coding_checks_unavailable();
  if (total === undefined || failure === undefined || pending === undefined) return "";
  if (total === 0) return m.agents_activity_coding_checks_none();
  if (total === 1 && failure > 0) return m.agents_activity_coding_check_failed();
  if (total === 1 && pending > 0) return m.agents_activity_coding_check_running();
  if (total === 1) return m.agents_activity_coding_check_passed();
  if (failure > 0) return m.agents_activity_coding_checks_failed({ failure, total });
  if (pending > 0) return m.agents_activity_coding_checks_running({ pending, total });

  return m.agents_activity_coding_checks_passed({ total });
};

export const describePullRequestReviews = ({ reviews }: StreamedPullRequestStatusOutput) => {
  if (
    !reviews ||
    reviews.changesRequested === undefined ||
    reviews.approved === undefined ||
    reviews.commented === undefined
  )
    return "";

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
): StreamedOpenedRepositoryOutput | undefined => {
  if (part.state !== "output-available" || !isRecord(part.output)) return;
  if (typeof part.output.repositoryId !== "string" || typeof part.output.fullName !== "string") {
    return;
  }

  return part.output as StreamedOpenedRepositoryOutput;
};
