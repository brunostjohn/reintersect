import { Toolkit } from "@effect/ai";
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
  CommitChanges,
  GitDiff,
  GitStatus,
  SubmitDraftPullRequest,
  SubmitWorkspaceConfigurationPullRequest,
} from "./gitTools";
import { ListPreviews, StartPreview, StopPreview } from "./previewTools";
import {
  GetWorkStatus,
  ListFiles,
  ListRepositories,
  OpenRepository,
  PublishFiles,
  ReadFile,
  SearchFiles,
} from "./repositoryTools";
import { CaptureScreenshot } from "./screenshotTools";
import { AwaitTasks, CheckTasks } from "./taskTools";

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
  CommitChanges,
  GitDiff,
  GitStatus,
  SubmitDraftPullRequest,
  SubmitWorkspaceConfigurationPullRequest,
} from "./gitTools";
export { ListPreviews, StartPreview, StopPreview } from "./previewTools";
export {
  GetWorkStatus,
  ListFiles,
  ListRepositories,
  OpenRepository,
  PublishFiles,
  ReadFile,
  SearchFiles,
} from "./repositoryTools";
export { CaptureScreenshot } from "./screenshotTools";
export { AwaitTasks, CheckTasks } from "./taskTools";

export const CodingToolkit = Toolkit.make(
  StartPreview,
  ListPreviews,
  StopPreview,
  ListRepositories,
  OpenRepository,
  GetWorkStatus,
  ListFiles,
  ReadFile,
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
  CaptureScreenshot,
  GitStatus,
  GitDiff,
  CommitChanges,
  SubmitDraftPullRequest,
  CheckPullRequest,
  SubmitWorkspaceConfigurationPullRequest,
);
