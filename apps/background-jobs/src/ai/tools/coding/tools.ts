import { Toolkit } from "@effect/ai";
import {
  BrowserClick,
  BrowserDrag,
  BrowserFillForm,
  BrowserHandleDialog,
  BrowserHover,
  BrowserPressKey,
  BrowserSelectOption,
  BrowserType,
  BrowserWaitFor,
} from "./browserInputTools";
import {
  BrowserClose,
  BrowserConsoleMessages,
  BrowserEmulateMedia,
  BrowserEvaluate,
  BrowserNetworkRequest,
  BrowserNetworkRequests,
  BrowserResize,
  BrowserScreenshot,
  BrowserTabs,
} from "./browserInspectTools";
import {
  BrowserFind,
  BrowserNavigate,
  BrowserNavigateBack,
  BrowserOpenPreview,
  BrowserSnapshot,
} from "./browserNavigationTools";
import { EvalPlaywrightScript, RunPlaywrightScript } from "./browserScriptTools";
import {
  CheckCommand,
  ReadCommandOutput,
  RunCode,
  RunCommand,
  SendCommandInput,
  StartCommand,
  StopCommand,
} from "./commandTools";
import { CreateFile, DeleteFile, EditFile } from "./fileTools";
import {
  CheckPullRequest,
  ClosePullRequest,
  CommitChanges,
  GitDiff,
  GitStatus,
  MarkPullRequestReady,
  SubmitDraftPullRequest,
  SubmitWorkspaceConfigurationPullRequest,
} from "./gitTools";
import { ListPreviews, ShowPreview, StartPreview, StopPreview } from "./previewTools";
import {
  DownloadAsset,
  GetWorkStatus,
  ListFiles,
  ListRepositories,
  OpenRepository,
  PublishFiles,
  ReadFile,
  SearchFiles,
} from "./repositoryTools";
import { AwaitTasks, CheckTasks } from "./taskTools";

export {
  BrowserClick,
  BrowserDrag,
  BrowserFillForm,
  BrowserHandleDialog,
  BrowserHover,
  BrowserPressKey,
  BrowserSelectOption,
  BrowserType,
  BrowserWaitFor,
} from "./browserInputTools";
export {
  BrowserClose,
  BrowserConsoleMessages,
  BrowserEmulateMedia,
  BrowserEvaluate,
  BrowserNetworkRequest,
  BrowserNetworkRequests,
  BrowserResize,
  BrowserScreenshot,
  BrowserTabs,
} from "./browserInspectTools";
export {
  BrowserFind,
  BrowserNavigate,
  BrowserNavigateBack,
  BrowserOpenPreview,
  BrowserSnapshot,
} from "./browserNavigationTools";
export { EvalPlaywrightScript, RunPlaywrightScript } from "./browserScriptTools";
export {
  CheckCommand,
  ReadCommandOutput,
  RunCode,
  RunCommand,
  SendCommandInput,
  StartCommand,
  StopCommand,
} from "./commandTools";
export { CreateFile, DeleteFile, EditFile } from "./fileTools";
export {
  CheckPullRequest,
  ClosePullRequest,
  CommitChanges,
  GitDiff,
  GitStatus,
  MarkPullRequestReady,
  SubmitDraftPullRequest,
  SubmitWorkspaceConfigurationPullRequest,
} from "./gitTools";
export { ListPreviews, ShowPreview, StartPreview, StopPreview } from "./previewTools";
export {
  DownloadAsset,
  GetWorkStatus,
  ListFiles,
  ListRepositories,
  OpenRepository,
  PublishFiles,
  ReadFile,
  SearchFiles,
} from "./repositoryTools";
export { AwaitTasks, CheckTasks } from "./taskTools";

export const CodingToolkit = Toolkit.make(
  StartPreview,
  ListPreviews,
  ShowPreview,
  StopPreview,
  ListRepositories,
  OpenRepository,
  GetWorkStatus,
  ListFiles,
  ReadFile,
  DownloadAsset,
  PublishFiles,
  SearchFiles,
  EditFile,
  CreateFile,
  DeleteFile,
  RunCommand,
  StartCommand,
  AwaitTasks,
  CheckTasks,
  CheckCommand,
  ReadCommandOutput,
  SendCommandInput,
  StopCommand,
  RunCode,
  BrowserNavigate,
  BrowserOpenPreview,
  BrowserNavigateBack,
  BrowserSnapshot,
  BrowserFind,
  BrowserClick,
  BrowserType,
  BrowserFillForm,
  BrowserPressKey,
  BrowserHover,
  BrowserSelectOption,
  BrowserDrag,
  BrowserWaitFor,
  BrowserScreenshot,
  BrowserConsoleMessages,
  BrowserNetworkRequests,
  BrowserNetworkRequest,
  BrowserResize,
  BrowserEmulateMedia,
  BrowserHandleDialog,
  BrowserEvaluate,
  BrowserTabs,
  BrowserClose,
  EvalPlaywrightScript,
  RunPlaywrightScript,
  GitStatus,
  GitDiff,
  CommitChanges,
  SubmitDraftPullRequest,
  MarkPullRequestReady,
  ClosePullRequest,
  CheckPullRequest,
  SubmitWorkspaceConfigurationPullRequest,
);
