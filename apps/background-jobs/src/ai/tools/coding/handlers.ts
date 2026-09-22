import type { Tool } from "@effect/ai";
import type { MemberAgentConversationCodingRepository } from "@reintersect/database";
import type { PullRequestResult } from "./schemas";
import { createId } from "@paralleldrive/cuid2";
import { redactSecrets } from "@reintersect/effect/utils";
import { Cause, Effect, Option, Queue, Schema, Stream } from "effect";
import { CodingWorkspace } from "#services/codingWorkspace";
import { pullRequestPresentation } from "#services/codingWorkspaceHelpers";
import { publishSandboxFiles } from "#services/codingWorkspacePublish";
import {
  CheckCommandLive,
  ReadCommandOutputLive,
  RunCodeLive,
  RunCommandLive,
  SendCommandInputLive,
  StartCommandLive,
  StopCommandLive,
} from "./commandHandlers";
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
} from "./fileHandlers";
import { CaptureScreenshotLive } from "./screenshotHandlers";
import { SearchFilesLive } from "./searchHandlers";
import { AwaitTasksLive, CheckTasksLive } from "./taskHandlers";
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
  runCommandStream,
  SendCommandInputLive,
  StartCommandLive,
  StopCommandLive,
} from "./commandHandlers";
export {
  CreateFileLive,
  DeleteFileLive,
  EditFileLive,
  ListFilesLive,
  ReadFileLive,
} from "./fileHandlers";
export { SearchFilesLive } from "./searchHandlers";

const STATIC_FAILURE_CODES: Partial<Record<CodingToolFailure["_tag"], CodingErrorCode>> = {
  CodingBranchRejectedError: "BRANCH_REJECTED",
  CodingCommandNotFoundError: "COMMAND_NOT_FOUND",
  CodingEnvironmentUnavailableError: "ENVIRONMENT_UNAVAILABLE",
  CodingProtectedBranchError: "PROTECTED_BRANCH",
  CodingRepositoryNotFoundError: "REPOSITORY_NOT_FOUND",
};

const RECOVERY_BY_CODE: Partial<Record<CodingErrorCode, string>> = {
  BRANCH_REJECTED: "Choose a branch name that fits the required shape, then try again.",
  COMMAND_NOT_FOUND: "Check the command ID, or start the command again.",
  COMMIT_FAILED: "Fix what the output reports, then commit again.",
  ENVIRONMENT_UNAVAILABLE: "Open the repository again, then retry this step.",
  GITHUB_NOT_CONNECTED:
    "Tell the user this workspace has no active GitHub connection and stop. Retrying will not help until they connect GitHub in workspace settings.",
  GITHUB_UNAVAILABLE: "Try again in a moment. If GitHub keeps failing, check its status page.",
  INVALID_COMMIT_MESSAGE: "Write the message as type(scope): summary, then commit again.",
  INVALID_PATH: "Use a repository-relative path, then try again.",
  PATH_OUTSIDE_REPOSITORY: "Use a path inside the open repository, then try again.",
  PROTECTED_BRANCH: "Open a pull request instead of pushing to this branch.",
  REPOSITORY_AMBIGUOUS: "Pass the repository ID or its workDir from OpenRepository.",
  REPOSITORY_NOT_FOUND: "Check that the GitHub connection includes this repository.",
  REPOSITORY_NOT_OPEN:
    "Only a repository ID or workDir that OpenRepository returned names an open repository. Open it first, or omit repositoryId when one repository is open.",
};

const legacyFailureCode = (failure: CodingToolFailure): CodingErrorCode => {
  if (failure._tag === "CodingPathRejectedError") {
    return failure.message.includes("outside") ? "PATH_OUTSIDE_REPOSITORY" : "INVALID_PATH";
  }
  if (failure._tag === "CodingGithubUnavailableError") {
    return failure.code ?? "GITHUB_UNAVAILABLE";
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

  return yield* workspace.listRepositories();
});

export const OpenRepositoryLive = Effect.fn("ai.OpenRepositoryLive")(function* (
  input: Tool.Parameters<typeof OpenRepository>,
) {
  const workspace = yield* CodingWorkspace;

  return yield* workspace.openRepository(input);
});

export const PublishFilesLive = (input: Tool.Parameters<typeof PublishFiles>) =>
  publishSandboxFiles(input.paths);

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
  const listing = yield* workspace.listRepositories();
  const selected = listing.repositories.find(
    ({ repositoryId }) => repositoryId === input.repositoryId,
  );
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
    status: redactSecrets(status.output),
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
        Effect.flatMap(CodingWorkspace, (workspace) => workspace.startPreview(input)).pipe(
          Effect.map((previews) => ({ previews })),
        ),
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
    AwaitTasks: (input) => normalizeCodingToolFailure(AwaitTasksLive(input)),
    CheckTasks: (input) => normalizeCodingToolFailure(CheckTasksLive(input)),
    CheckCommand: (input) => normalizeCodingToolFailure(CheckCommandLive(input)),
    ReadCommandOutput: (input) => normalizeCodingToolFailure(ReadCommandOutputLive(input)),
    SendCommandInput: (input) => normalizeCodingToolFailure(SendCommandInputLive(input)),
    StopCommand: (input) => normalizeCodingToolFailure(StopCommandLive(input)),
    RunCode: (input) => normalizeCodingToolFailure(RunCodeLive(input)),
    CaptureScreenshot: (input) => normalizeCodingToolFailure(CaptureScreenshotLive(input)),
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
