import { Toolkit } from "@effect/ai";
import {
  CheckCommand,
  ReadCommandOutput,
  RunCode,
  RunCommand,
  SendCommandInput,
  StartCommand,
  StopCommand,
  WaitCommand,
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

export {
  CheckCommand,
  ReadCommandOutput,
  RunCode,
  RunCommand,
  SendCommandInput,
  StartCommand,
  StopCommand,
  WaitCommand,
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
  WaitCommand,
  CheckCommand,
  ReadCommandOutput,
  SendCommandInput,
  StopCommand,
  RunCode,
  GitStatus,
  GitDiff,
  CommitChanges,
  SubmitDraftPullRequest,
  CheckPullRequest,
  SubmitWorkspaceConfigurationPullRequest,
);
