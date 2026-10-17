import type { Tool } from "@effect/ai";
import type { MemberAgentConversationCodingRepository } from "@reintersect/database";
import type { PullRequestResult, SubmitDraftPullRequestResult } from "./schemas";
import { redactSecrets } from "@reintersect/effect/utils";
import { Effect, Option, Queue, Stream } from "effect";
import { CodingWorkspace } from "#services/codingWorkspace";
import { pullRequestPresentation } from "#services/codingWorkspaceHelpers";
import { publishSandboxFiles } from "#services/codingWorkspacePublish";
import {
  BrowserFindLive,
  BrowserNetworkRequestLive,
  BrowserWaitForLive,
  browserActionLive,
} from "./browserHandlers";
import {
  BrowserCloseResult,
  BrowserConsoleMessagesResult,
  BrowserEvaluateResult,
  BrowserNetworkRequestsResult,
  BrowserTabsResult,
} from "./browserInspectSchemas";
import { BrowserOpenPreviewLive } from "./browserPreviewHandlers";
import { BrowserActionResult, BrowserSnapshotResult } from "./browserSchemas";
import { BrowserScreenshotLive } from "./browserScreenshotHandler";
import { EvalPlaywrightScriptLive, RunPlaywrightScriptLive } from "./browserScriptHandlers";
import { normalizeCodingToolFailure } from "./codingToolFailure";
import {
  CheckCommandLive,
  ReadCommandOutputLive,
  RunCodeLive,
  RunCommandLive,
  SendCommandInputLive,
  StartCommandLive,
  StopCommandLive,
} from "./commandHandlers";
import { DownloadAssetLive } from "./downloadAsset";
import { CodingEnvironmentUnavailableError, type CodingToolFailure } from "./errors";
import {
  CreateFileLive,
  DeleteFileLive,
  EditFileLive,
  ListFilesLive,
  ReadFileLive,
} from "./fileHandlers";
import {
  ListPreviewsLive,
  ShowPreviewLive,
  StartPreviewLive,
  StopPreviewLive,
} from "./previewHandlers";
import { SearchFilesLive } from "./searchHandlers";
import { AwaitTasksLive, CheckTasksLive } from "./taskHandlers";
import {
  type CheckPullRequest,
  type ClosePullRequest,
  CodingToolkit,
  type CommitChanges,
  type GetWorkStatus,
  type GitDiff,
  type GitStatus,
  type MarkPullRequestReady,
  type OpenRepository,
  type PublishFiles,
  type SubmitDraftPullRequest,
  type SubmitWorkspaceConfigurationPullRequest,
} from "./tools";

export { normalizeCodingToolFailure } from "./codingToolFailure";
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
export { DownloadAssetLive } from "./downloadAsset";
export {
  CreateFileLive,
  DeleteFileLive,
  EditFileLive,
  ListFilesLive,
  ReadFileLive,
} from "./fileHandlers";
export { SearchFilesLive } from "./searchHandlers";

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
          branch: input.branchName ?? input.continueBranch ?? selected.defaultBranch,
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
    const queue = yield* Queue.unbounded<ToolStreamEvent<SubmitDraftPullRequestResult>>();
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

export const MarkPullRequestReadyLive = Effect.fn("ai.MarkPullRequestReadyLive")(function* (
  input: Tool.Parameters<typeof MarkPullRequestReady>,
) {
  const workspace = yield* CodingWorkspace;

  return yield* workspace.markPullRequestReady(input);
});

export const ClosePullRequestLive = Effect.fn("ai.ClosePullRequestLive")(function* (
  input: Tool.Parameters<typeof ClosePullRequest>,
) {
  const workspace = yield* CodingWorkspace;

  return yield* workspace.closePullRequest(input);
});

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

export const CodingToolkitLive = CodingToolkit.toLayer(
  Effect.succeed({
    StartPreview: (input) => normalizeCodingToolFailure(StartPreviewLive(input)),
    ListPreviews: () => normalizeCodingToolFailure(ListPreviewsLive()),
    ShowPreview: (input) => normalizeCodingToolFailure(ShowPreviewLive(input)),
    StopPreview: (input) => normalizeCodingToolFailure(StopPreviewLive(input)),
    ListRepositories: () => normalizeCodingToolFailure(ListRepositoriesLive()),
    OpenRepository: (input) => normalizeCodingToolFailure(OpenRepositoryLive(input)),
    GetWorkStatus: (input) => normalizeCodingToolFailure(GetWorkStatusLive(input)),
    ListFiles: (input) => normalizeCodingToolFailure(ListFilesLive(input)),
    ReadFile: (input) => normalizeCodingToolFailure(ReadFileLive(input)),
    DownloadAsset: (input) => normalizeCodingToolFailure(DownloadAssetLive(input)),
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
    BrowserNavigate: (input) =>
      normalizeCodingToolFailure(
        browserActionLive({ op: "navigate", result: BrowserActionResult })(input),
      ),
    BrowserOpenPreview: (input) => normalizeCodingToolFailure(BrowserOpenPreviewLive(input)),
    BrowserNavigateBack: (input) =>
      normalizeCodingToolFailure(
        browserActionLive({ op: "back", result: BrowserActionResult })(input),
      ),
    BrowserSnapshot: (input) =>
      normalizeCodingToolFailure(
        browserActionLive({ op: "snapshot", result: BrowserSnapshotResult })(input),
      ),
    BrowserFind: (input) => normalizeCodingToolFailure(BrowserFindLive(input)),
    BrowserClick: (input) =>
      normalizeCodingToolFailure(
        browserActionLive({ op: "click", result: BrowserActionResult })(input),
      ),
    BrowserType: (input) =>
      normalizeCodingToolFailure(
        browserActionLive({ op: "type", result: BrowserActionResult })(input),
      ),
    BrowserFillForm: (input) =>
      normalizeCodingToolFailure(
        browserActionLive({ op: "fillForm", result: BrowserActionResult })(input),
      ),
    BrowserPressKey: (input) =>
      normalizeCodingToolFailure(
        browserActionLive({ op: "pressKey", result: BrowserActionResult })(input),
      ),
    BrowserHover: (input) =>
      normalizeCodingToolFailure(
        browserActionLive({ op: "hover", result: BrowserActionResult })(input),
      ),
    BrowserSelectOption: (input) =>
      normalizeCodingToolFailure(
        browserActionLive({ op: "selectOption", result: BrowserActionResult })(input),
      ),
    BrowserDrag: (input) =>
      normalizeCodingToolFailure(
        browserActionLive({ op: "drag", result: BrowserActionResult })(input),
      ),
    BrowserWaitFor: (input) => normalizeCodingToolFailure(BrowserWaitForLive(input)),
    BrowserScreenshot: (input) => normalizeCodingToolFailure(BrowserScreenshotLive(input)),
    BrowserConsoleMessages: (input) =>
      normalizeCodingToolFailure(
        browserActionLive({ op: "console", result: BrowserConsoleMessagesResult })(input),
      ),
    BrowserNetworkRequests: (input) =>
      normalizeCodingToolFailure(
        browserActionLive({ op: "requests", result: BrowserNetworkRequestsResult })(input),
      ),
    BrowserNetworkRequest: (input) => normalizeCodingToolFailure(BrowserNetworkRequestLive(input)),
    BrowserResize: (input) =>
      normalizeCodingToolFailure(
        browserActionLive({ op: "resize", result: BrowserActionResult })(input),
      ),
    BrowserEmulateMedia: (input) =>
      normalizeCodingToolFailure(
        browserActionLive({ op: "emulateMedia", result: BrowserActionResult })(input),
      ),
    BrowserHandleDialog: (input) =>
      normalizeCodingToolFailure(
        browserActionLive({ op: "handleDialog", result: BrowserActionResult })(input),
      ),
    BrowserEvaluate: (input) =>
      normalizeCodingToolFailure(
        browserActionLive({ op: "evaluate", result: BrowserEvaluateResult })(input),
      ),
    BrowserTabs: (input) =>
      normalizeCodingToolFailure(
        browserActionLive({ op: "tabs", result: BrowserTabsResult })(input),
      ),
    BrowserClose: (input) =>
      normalizeCodingToolFailure(
        browserActionLive({ op: "close", result: BrowserCloseResult })(input),
      ),
    EvalPlaywrightScript: (input) => normalizeCodingToolFailure(EvalPlaywrightScriptLive(input)),
    RunPlaywrightScript: (input) => normalizeCodingToolFailure(RunPlaywrightScriptLive(input)),
    GitStatus: (input) => normalizeCodingToolFailure(GitStatusLive(input)),
    GitDiff: (input) => normalizeCodingToolFailure(GitDiffLive(input)),
    CommitChanges: (input) => normalizeCodingToolFailure(CommitChangesLive(input)),
    SubmitDraftPullRequest: (input) =>
      normalizeCodingToolFailure(SubmitDraftPullRequestLive(input)),
    MarkPullRequestReady: (input) => normalizeCodingToolFailure(MarkPullRequestReadyLive(input)),
    ClosePullRequest: (input) => normalizeCodingToolFailure(ClosePullRequestLive(input)),
    CheckPullRequest: (input) => normalizeCodingToolFailure(CheckPullRequestLive(input)),
    SubmitWorkspaceConfigurationPullRequest: (input) =>
      normalizeCodingToolFailure(SubmitWorkspaceConfigurationPullRequestLive(input)),
  }),
);
