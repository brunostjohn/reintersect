import type { Tool } from "@effect/ai";
import type { MemberAgentConversationCodingRepository } from "@reintersect/database";
import type { PullRequestResult } from "./schemas";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, CurrentUser, S3Service } from "@reintersect/effect/services";
import { Cause, Effect, Option, Queue, Ref, Schema, Stream } from "effect";
import { CodingWorkspace } from "#services/codingWorkspace";
import { pullRequestPresentation, visibleText } from "#services/codingWorkspaceHelpers";
import { regularFileSize } from "#services/codingWorkspacePaths";
import {
  CheckCommandLive,
  ReadCommandOutputLive,
  RunCodeLive,
  RunCommandLive,
  SendCommandInputLive,
  StartCommandLive,
  StopCommandLive,
  WaitCommandLive,
} from "./commandHandlers";
import { CodingConversationContext } from "./context";
import {
  CodingActionableError,
  CodingEnvironmentUnavailableError,
  type CodingErrorCode,
  CodingSemanticFailure,
  type CodingToolFailure,
} from "./errors";
import {
  CreateFileLive,
  DeleteFileLive,
  EditFileLive,
  ListFilesLive,
  ReadFileLive,
  SearchFilesLive,
} from "./fileHandlers";
import {
  type CheckPullRequest,
  CodingToolkit,
  type CommitChanges,
  type GetWorkStatus,
  type GitDiff,
  type GitStatus,
  type OpenRepository,
  type PublishFiles,
  type SubmitDraftPullRequest,
  type SubmitWorkspaceConfigurationPullRequest,
} from "./tools";

export {
  CheckCommandLive,
  ReadCommandOutputLive,
  RunCodeLive,
  RunCommandLive,
  SendCommandInputLive,
  StartCommandLive,
  StopCommandLive,
  WaitCommandLive,
} from "./commandHandlers";
export {
  CreateFileLive,
  DeleteFileLive,
  EditFileLive,
  ListFilesLive,
  ReadFileLive,
  SearchFilesLive,
} from "./fileHandlers";

const STATIC_FAILURE_CODES: Partial<Record<CodingToolFailure["_tag"], CodingErrorCode>> = {
  CodingBranchRejectedError: "BRANCH_REJECTED",
  CodingCommandNotFoundError: "COMMAND_NOT_FOUND",
  CodingEnvironmentUnavailableError: "ENVIRONMENT_UNAVAILABLE",
  CodingGithubUnavailableError: "GITHUB_UNAVAILABLE",
  CodingProtectedBranchError: "PROTECTED_BRANCH",
  CodingRepositoryNotFoundError: "REPOSITORY_NOT_FOUND",
  CodingRepositoryNotOpenError: "REPOSITORY_NOT_OPEN",
};

const RECOVERY_BY_CODE: Partial<Record<CodingErrorCode, string>> = {
  BRANCH_REJECTED: "Choose a branch name that fits the required shape, then try again.",
  COMMAND_NOT_FOUND: "Check the command ID, or start the command again.",
  COMMIT_FAILED: "Fix what the output reports, then commit again.",
  ENVIRONMENT_UNAVAILABLE: "Open the repository again, then retry this step.",
  GITHUB_UNAVAILABLE: "Try again in a moment. If GitHub keeps failing, check its status page.",
  INVALID_COMMIT_MESSAGE: "Write the message as type(scope): summary, then commit again.",
  INVALID_PATH: "Use a repository-relative path, then try again.",
  PATH_OUTSIDE_REPOSITORY: "Use a path inside the open repository, then try again.",
  PROTECTED_BRANCH: "Open a pull request instead of pushing to this branch.",
  REPOSITORY_NOT_FOUND: "Check that the GitHub connection includes this repository.",
  REPOSITORY_NOT_OPEN:
    "The sandbox itself is not a repository: only an ID that OpenRepository returned names an open one. Omit repositoryId for sandbox files and commands, or open the repository first.",
};

const legacyFailureCode = (failure: CodingToolFailure): CodingErrorCode => {
  if (failure._tag === "CodingPathRejectedError") {
    return failure.message.includes("outside") ? "PATH_OUTSIDE_REPOSITORY" : "INVALID_PATH";
  }
  if (failure._tag === "CodingCommitRejectedError") {
    return (
      failure.code ??
      (failure.message.includes("Conventional Commit") ? "INVALID_COMMIT_MESSAGE" : "COMMIT_FAILED")
    );
  }

  return STATIC_FAILURE_CODES[failure._tag] ?? "ENVIRONMENT_UNAVAILABLE";
};

export const ListRepositoriesLive = Effect.fn("ai.ListRepositoriesLive")(function* () {
  const workspace = yield* CodingWorkspace;

  return { repositories: yield* workspace.listRepositories() };
});

export const OpenRepositoryLive = Effect.fn("ai.OpenRepositoryLive")(function* (
  input: Tool.Parameters<typeof OpenRepository>,
) {
  const workspace = yield* CodingWorkspace;

  return yield* workspace.openRepository(input);
});

const PUBLISHED_MIME_TYPES: Record<string, string> = {
  csv: "text/csv",
  gif: "image/gif",
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  json: "application/json",
  m4a: "audio/mp4",
  md: "text/markdown",
  mov: "video/quicktime",
  mp3: "audio/mpeg",
  mp4: "video/mp4",
  ogg: "audio/ogg",
  pdf: "application/pdf",
  png: "image/png",
  txt: "text/plain",
  wav: "audio/wav",
  webm: "video/webm",
  webp: "image/webp",
};

const publishedMimeType = (path: string) =>
  PUBLISHED_MIME_TYPES[path.toLowerCase().split(".").at(-1) ?? ""] ?? "application/octet-stream";

const publishedFileName = (path: string) =>
  (path.split("/").at(-1) ?? "file")
    .normalize("NFKC")
    .replaceAll(/\p{Cc}/gu, "")
    .replace(/[^\p{L}\p{N}._ -]/gu, "_")
    .slice(0, 180) || "file";

const publishedFileNames = (paths: readonly string[]) =>
  paths.map((path, position) => {
    const fileName = publishedFileName(path);
    const collisionCount = paths
      .slice(0, position)
      .filter((priorPath) => publishedFileName(priorPath) === fileName).length;
    if (collisionCount === 0) return fileName;

    const dot = fileName.lastIndexOf(".");
    const suffix = ` (${collisionCount + 1})`;
    if (dot <= 0) return `${fileName.slice(0, 180 - suffix.length)}${suffix}`;

    const extension = fileName.slice(dot);
    return `${fileName.slice(0, 180 - suffix.length - extension.length)}${suffix}${extension}`;
  });

const MAX_PUBLISHED_FILE_BYTES = 250 * 1024 * 1024;
const PUBLISHED_DOCUMENT_MIME_TYPES = ["application/json", "application/pdf"];

const publishedMediaCategory = (mimeType: string) => {
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType.startsWith("audio/")) return "audio";
  if (mimeType.startsWith("video/")) return "video";
  if (mimeType.startsWith("text/") || PUBLISHED_DOCUMENT_MIME_TYPES.includes(mimeType)) {
    return "document";
  }
  return "other";
};

export const PublishFilesLive = Effect.fn("ai.PublishFilesLive")(function* (
  input: Tool.Parameters<typeof PublishFiles>,
) {
  const workspace = yield* CodingWorkspace;
  const db = yield* PrismaService;
  const s3 = yield* S3Service;
  const analytics = yield* AnalyticsService;
  const currentUser = yield* CurrentUser;
  const context = yield* CodingConversationContext;

  if (context.assistantMessageId === undefined) {
    return yield* new CodingEnvironmentUnavailableError({
      message: "Files can't be published before the reply they belong to exists.",
    });
  }
  const assistantMessageId = yield* Ref.get(context.assistantMessageId);
  const requestedFileNames = publishedFileNames(input.paths);
  const existing = yield* db.memberAgentConversationAttachment.findMany({
    where: { assistantMessageId },
    select: { id: true },
  });
  const prepared = yield* Effect.forEach(input.paths, (path, position) =>
    Effect.gen(function* () {
      const located = yield* workspace.filePath({ repositoryId: input.repositoryId, path });
      const byteSize = yield* regularFileSize(located);
      return {
        id: createId(),
        located,
        byteSize,
        fileName: requestedFileNames[position] ?? "file",
        mimeType: publishedMimeType(path),
      };
    }),
  );
  const totalBytes = prepared.reduce((total, file) => total + file.byteSize, 0);
  if (totalBytes > MAX_PUBLISHED_FILE_BYTES) {
    return yield* new CodingActionableError({
      code: "OUTPUT_LIMIT_EXCEEDED",
      message: "Published files can total at most 250 MB.",
      suggestedRecovery: "Publish a smaller result or fewer files.",
    });
  }

  const contents = yield* Effect.forEach(prepared, (file) =>
    Effect.gen(function* () {
      const bytes = yield* file.located.sandbox.readBinaryFile({ path: file.located.absolute });
      if (bytes.byteLength !== file.byteSize) {
        return yield* new CodingActionableError({
          code: "STALE_FILE",
          message: "An output file changed while it was being published.",
          suggestedRecovery: "Wait for the writer to finish and publish the completed file.",
        });
      }
      return { ...file, bytes };
    }),
  );
  const uploaded = yield* Effect.forEach(
    contents,
    (file) => {
      const key = `${currentUser.orgId}/${context.conversationId}/${assistantMessageId}/${file.id}-${file.fileName}`;
      return s3
        .uploadAgentAttachment({
          key,
          file: file.bytes,
          contentLength: file.bytes.byteLength,
          contentType: file.mimeType,
        })
        .pipe(Effect.as({ ...file, key }));
    },
    { concurrency: 3 },
  );

  yield* db
    .$transaction(
      Effect.forEach(
        uploaded,
        (file, position) =>
          Effect.gen(function* () {
            yield* db.fileUpload.create({
              data: {
                id: file.id,
                memberId: currentUser.memberId,
                fileName: file.fileName,
                mimeType: file.mimeType,
                fileSize: file.bytes.byteLength,
                locationId: assistantMessageId,
                bucket: s3.agentAttachmentsBucket,
                objectUrl: file.key,
                status: "Uploaded",
                agentAttachmentSource: "Agent",
              },
            });
            yield* db.memberAgentConversationAttachment.create({
              data: {
                fileUploadId: file.id,
                assistantMessageId,
                position: existing.length + position,
              },
            });
          }),
        { discard: true },
      ),
    )
    .pipe(
      Effect.onError(() =>
        Effect.forEach(uploaded, (file) => s3.deleteAgentAttachment(file.key).pipe(Effect.ignore), {
          discard: true,
        }),
      ),
    );

  const categories = prepared.map((file) => publishedMediaCategory(file.mimeType));
  yield* analytics
    .sessionFromCtx(currentUser)
    .capture("agent_files_published", {
      conversation_id: context.conversationId,
      assistant_message_id: assistantMessageId,
      attachment_count: prepared.length,
      total_bytes: totalBytes,
      image_count: categories.filter((value) => value === "image").length,
      document_count: categories.filter((value) => value === "document").length,
      audio_count: 0,
      video_count: 0,
      other_count: categories.filter((value) => value === "other").length,
    })
    .pipe(Effect.ignore);

  return {
    files: prepared.map((file) => ({
      attachmentId: file.id,
      fileName: file.fileName,
      mimeType: file.mimeType,
      fileSize: file.byteSize,
    })),
  };
});

type ToolStreamEvent<A> =
  | { readonly _tag: "Value"; readonly value: A }
  | { readonly _tag: "Failure"; readonly error: CodingToolFailure }
  | { readonly _tag: "End" };

const settleToolStream =
  <A>(queue: Queue.Queue<ToolStreamEvent<A>>) =>
  <R>(effect: Effect.Effect<A, CodingToolFailure, R>) =>
    effect.pipe(
      Effect.matchEffect({
        onFailure: (error) =>
          Queue.offerAll(queue, [{ _tag: "Failure" as const, error }, { _tag: "End" as const }]),
        onSuccess: (value) =>
          Queue.offerAll(queue, [{ _tag: "Value" as const, value }, { _tag: "End" as const }]),
      }),
      Effect.forkScoped,
    );

const toolStream = <A>(queue: Queue.Queue<ToolStreamEvent<A>>) =>
  Stream.fromQueue(queue).pipe(
    Stream.takeWhile((event) => event._tag !== "End"),
    Stream.mapEffect((event) =>
      event._tag === "Failure" ? Effect.fail(event.error) : Effect.succeed(event.value),
    ),
  );

export const OpenRepositoryStreamLive = Effect.fn("ai.OpenRepositoryStreamLive")(function* (
  input: Tool.Parameters<typeof OpenRepository>,
) {
  const workspace = yield* CodingWorkspace;
  const repositories = yield* workspace.listRepositories();
  const selected = repositories.find(({ repositoryId }) => repositoryId === input.repositoryId);
  if (selected === undefined) {
    return yield* new CodingEnvironmentUnavailableError({
      message: "This repository is no longer available to this workspace.",
    });
  }

  const queue = yield* Queue.unbounded<ToolStreamEvent<Tool.Success<typeof OpenRepository>>>();
  yield* workspace
    .openRepository(input, (setup) =>
      Queue.offer(queue, {
        _tag: "Value",
        value: {
          repositoryId: input.repositoryId,
          fullName: selected.fullName,
          defaultBranch: selected.defaultBranch,
          branch: input.branchName,
          workDir: "",
          cacheBypassed: input.bypassCache ?? false,
          cache: [],
          setup,
        },
      }).pipe(Effect.asVoid),
    )
    .pipe(normalizeCodingToolFailure, settleToolStream(queue));

  return toolStream(queue);
});

export const GitStatusLive = Effect.fn("ai.GitStatusLive")(function* (
  input: Tool.Parameters<typeof GitStatus>,
) {
  const workspace = yield* CodingWorkspace;
  const opened = yield* workspace.repository(input);
  const status = yield* opened.sandbox.executeCommand({
    cwd: opened.repo.localPath,
    command: "git status --short --branch",
  });
  if (status.exitCode !== 0) {
    return yield* new CodingEnvironmentUnavailableError({
      message: "The coding environment couldn't read the repository status.",
    });
  }

  return {
    branch: opened.repo.branchName ?? opened.repo.defaultBranch,
    status: visibleText(status.output),
    clean: status.stdout
      .split("\n")
      .slice(1)
      .every((line) => line.length === 0),
  };
});

export const GitDiffLive = Effect.fn("ai.GitDiffLive")(function* (
  input: Tool.Parameters<typeof GitDiff>,
) {
  const workspace = yield* CodingWorkspace;

  return yield* workspace.diff(input);
});

export const CommitChangesLive = Effect.fn("ai.CommitChangesLive")(function* (
  input: Tool.Parameters<typeof CommitChanges>,
) {
  const workspace = yield* CodingWorkspace;

  return yield* workspace.commit(input);
});

export const SubmitDraftPullRequestLive = Effect.fn("ai.SubmitDraftPullRequestLive")(function* (
  input: Tool.Parameters<typeof SubmitDraftPullRequest>,
) {
  const workspace = yield* CodingWorkspace;

  return yield* workspace.submitDraftPullRequest(input);
});

type StoredPullRequestState = Pick<
  MemberAgentConversationCodingRepository,
  "owner" | "name" | "branchName" | "pullRequestNumber" | "pullRequestUrl" | "pullRequestState"
>;

const storedDraftPullRequest = (title: string, repo: StoredPullRequestState) =>
  repo.pullRequestNumber === null || repo.pullRequestUrl === null || repo.branchName === null
    ? Option.none<PullRequestResult>()
    : Option.some<PullRequestResult>({
        repository: `${repo.owner}/${repo.name}`,
        number: repo.pullRequestNumber,
        title,
        url: repo.pullRequestUrl,
        ...pullRequestPresentation(repo.pullRequestState),
        branch: repo.branchName,
        status: "updated",
      });

export const SubmitDraftPullRequestStreamLive = Effect.fn("ai.SubmitDraftPullRequestStreamLive")(
  function* (input: Tool.Parameters<typeof SubmitDraftPullRequest>) {
    const workspace = yield* CodingWorkspace;

    const opened = yield* normalizeCodingToolFailure(workspace.repository(input));
    const queue = yield* Queue.unbounded<ToolStreamEvent<PullRequestResult>>();
    yield* Queue.offerAll(
      queue,
      Option.toArray(storedDraftPullRequest(input.title, opened.repo)).map((value) => ({
        _tag: "Value" as const,
        value,
      })),
    );
    yield* workspace
      .submitDraftPullRequest(input)
      .pipe(normalizeCodingToolFailure, settleToolStream(queue));

    return toolStream(queue);
  },
);

export const CheckPullRequestLive = Effect.fn("ai.CheckPullRequestLive")(function* (
  input: Tool.Parameters<typeof CheckPullRequest>,
) {
  const workspace = yield* CodingWorkspace;

  return yield* workspace.checkPullRequest(input);
});

export const GetWorkStatusLive = Effect.fn("ai.GetWorkStatusLive")(function* (
  _input: Tool.Parameters<typeof GetWorkStatus>,
) {
  const workspace = yield* CodingWorkspace;

  return yield* workspace.workStatus();
});

export const SubmitWorkspaceConfigurationPullRequestLive = Effect.fn(
  "ai.SubmitWorkspaceConfigurationPullRequestLive",
)(function* (input: Tool.Parameters<typeof SubmitWorkspaceConfigurationPullRequest>) {
  const workspace = yield* CodingWorkspace;

  return yield* workspace.submitWorkspaceConfigurationPullRequest(input);
});

export const normalizeCodingToolFailure = <A, E, R>(
  effect: Effect.Effect<A, E, R>,
): Effect.Effect<A, CodingToolFailure, R> =>
  effect.pipe(
    Effect.catchAll((error) =>
      Schema.decodeUnknown(CodingSemanticFailure)(error).pipe(
        Effect.matchEffect({
          onFailure: () => {
            const correlationId = createId();

            return Effect.logError("Unexpected coding tool failure", error).pipe(
              Effect.annotateLogs({ correlationId }),
              Effect.andThen(
                Effect.fail(
                  new CodingActionableError({
                    code: "INTERNAL_FAILURE",
                    message: "This tool failed unexpectedly.",
                    correlationId,
                    suggestedRecovery:
                      "Try once more. If it keeps failing, share the reference below with support.",
                  }),
                ),
              ),
            );
          },
          onSuccess: (failure) => {
            if (failure._tag === "CodingActionableError") return Effect.fail(failure);

            const code = legacyFailureCode(failure);

            return Effect.fail(
              new CodingActionableError({
                code,
                message: failure.message,
                path: "path" in failure ? failure.path : undefined,
                suggestedRecovery:
                  ("suggestedRecovery" in failure ? failure.suggestedRecovery : undefined) ??
                  RECOVERY_BY_CODE[code] ??
                  "Try this step again.",
              }),
            );
          },
        }),
      ),
    ),
    Effect.catchAllCause((cause) => {
      const failure = Cause.failureOption(cause);
      if (Option.isSome(failure)) return Effect.fail(failure.value);
      if (Cause.isInterruptedOnly(cause)) return Effect.failCause(cause);

      const correlationId = createId();

      return Effect.logError("Unexpected coding tool defect", cause).pipe(
        Effect.annotateLogs({ correlationId }),
        Effect.andThen(
          Effect.fail(
            new CodingActionableError({
              code: "INTERNAL_FAILURE",
              message: "This tool failed unexpectedly.",
              correlationId,
              suggestedRecovery:
                "Try once more. If it keeps failing, share the reference below with support.",
            }),
          ),
        ),
      );
    }),
  );

export const CodingToolkitLive = CodingToolkit.toLayer(
  Effect.succeed({
    StartPreview: (input) =>
      normalizeCodingToolFailure(
        Effect.flatMap(CodingWorkspace, (workspace) => workspace.startPreview(input)),
      ),
    ListPreviews: () =>
      normalizeCodingToolFailure(
        Effect.flatMap(CodingWorkspace, (workspace) => workspace.listPreviews()).pipe(
          Effect.map((previews) => ({ previews })),
        ),
      ),
    StopPreview: (input) =>
      normalizeCodingToolFailure(
        Effect.flatMap(CodingWorkspace, (workspace) => workspace.stopPreview(input.previewId)),
      ),
    ListRepositories: () => normalizeCodingToolFailure(ListRepositoriesLive()),
    OpenRepository: (input) => normalizeCodingToolFailure(OpenRepositoryLive(input)),
    GetWorkStatus: (input) => normalizeCodingToolFailure(GetWorkStatusLive(input)),
    ListFiles: (input) => normalizeCodingToolFailure(ListFilesLive(input)),
    ReadFile: (input) => normalizeCodingToolFailure(ReadFileLive(input)),
    PublishFiles: (input) => normalizeCodingToolFailure(PublishFilesLive(input)),
    SearchFiles: (input) => normalizeCodingToolFailure(SearchFilesLive(input)),
    EditFile: (input) => normalizeCodingToolFailure(EditFileLive(input)),
    CreateFile: (input) => normalizeCodingToolFailure(CreateFileLive(input)),
    DeleteFile: (input) => normalizeCodingToolFailure(DeleteFileLive(input)),
    RunCommand: (input) => normalizeCodingToolFailure(RunCommandLive(input)),
    StartCommand: (input) => normalizeCodingToolFailure(StartCommandLive(input)),
    WaitCommand: (input) => normalizeCodingToolFailure(WaitCommandLive(input)),
    CheckCommand: (input) => normalizeCodingToolFailure(CheckCommandLive(input)),
    ReadCommandOutput: (input) => normalizeCodingToolFailure(ReadCommandOutputLive(input)),
    SendCommandInput: (input) => normalizeCodingToolFailure(SendCommandInputLive(input)),
    StopCommand: (input) => normalizeCodingToolFailure(StopCommandLive(input)),
    RunCode: (input) => normalizeCodingToolFailure(RunCodeLive(input)),
    GitStatus: (input) => normalizeCodingToolFailure(GitStatusLive(input)),
    GitDiff: (input) => normalizeCodingToolFailure(GitDiffLive(input)),
    CommitChanges: (input) => normalizeCodingToolFailure(CommitChangesLive(input)),
    SubmitDraftPullRequest: (input) =>
      normalizeCodingToolFailure(SubmitDraftPullRequestLive(input)),
    CheckPullRequest: (input) => normalizeCodingToolFailure(CheckPullRequestLive(input)),
    SubmitWorkspaceConfigurationPullRequest: (input) =>
      normalizeCodingToolFailure(SubmitWorkspaceConfigurationPullRequestLive(input)),
  }),
);
