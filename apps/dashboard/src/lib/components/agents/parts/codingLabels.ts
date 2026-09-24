import type {
  CodingToolError,
  CodingToolName,
  CodingToolPart,
  RepositorySetupState,
} from "./codingActivity";
import {
  describePullRequestChecks,
  displayInputPath,
  displayPath,
  getCodingToolError,
  getCodingToolName,
  getCommitOutput,
  getFileChangeOutput,
  getInputQuery,
  getOpenedRepositoryOutput,
  getOutputStatus,
  getPublishedFiles,
  getPullRequestOutput,
  getPullRequestStatusOutput,
  getStartedPreviews,
  getTasksOutput,
} from "./codingActivity";
import {
  BROWSER_FAILURE_REASONS,
  BROWSER_ICONS,
  BROWSER_TOOL_ACTIONS,
  browserToolAction,
  isBrowserToolName,
  RETIRED_TOOL_ACTIONS,
} from "./codingBrowserActivity";
import { BROWSER_ACTIVITY_LABELS, RETIRED_ACTIVITY_LABELS } from "./codingBrowserLabels";
import { ELLIPSIS, ongoingLabel, pluralize, settledLabel } from "./sentence";

type CodingActivityIconType =
  | "bookOpen"
  | "camera"
  | "check"
  | "file"
  | "folderOpen"
  | "folderSearch"
  | "github"
  | "git"
  | "globe"
  | "pointer"
  | "pullRequest"
  | "pencil"
  | "search"
  | "terminal"
  | "upload";

const TERMINAL_ICON_TOOLS = new Set<CodingToolName>([
  "RunCommand",
  "StartCommand",
  "CheckCommand",
  "AwaitTasks",
  "CheckTasks",
  "ReadCommandOutput",
  "SendCommandInput",
  "StopCommand",
  "RunCode",
]);

export const getCodingActivityIcon = (name: CodingToolName): { type: CodingActivityIconType } => {
  if (isBrowserToolName(name)) return { type: BROWSER_ICONS[name] };
  if (name === "OpenRepository") return { type: "github" };
  if (
    name === "SubmitDraftPullRequest" ||
    name === "SubmitWorkspaceConfigurationPullRequest" ||
    name === "CheckPullRequest"
  ) {
    return { type: "pullRequest" };
  }
  if (name === "ReadFile") return { type: "bookOpen" };
  if (name === "ListFiles") return { type: "folderOpen" };
  if (name === "SearchFiles") return { type: "folderSearch" };
  if (name === "EditFile") return { type: "pencil" };
  if (name === "PublishFiles" || name === "CaptureScreenshot") return { type: "upload" };
  if (name === "CreateFile" || name === "DeleteFile" || name === "DownloadAsset") {
    return { type: "file" };
  }
  if (
    name === "GetWorkStatus" ||
    name === "CommitChanges" ||
    name === "GitStatus" ||
    name === "GitDiff"
  ) {
    return { type: "git" };
  }
  if (TERMINAL_ICON_TOOLS.has(name)) return { type: "terminal" };

  return { type: "check" };
};

const TOOL_ACTIONS: Record<CodingToolName, string> = {
  ...BROWSER_TOOL_ACTIONS,
  ...RETIRED_TOOL_ACTIONS,
  ListFiles: "list the files",
  ReadFile: "read the file",
  DownloadAsset: "download the attachment",
  SearchFiles: "search the files",
  GitStatus: "check Git status",
  GitDiff: "review the changes",
  EditFile: "edit the file",
  CreateFile: "create the file",
  DeleteFile: "delete the file",
  RunCommand: "run the command",
  StartCommand: "start the command",
  CheckCommand: "check the command",
  AwaitTasks: "wait for background tasks",
  CheckTasks: "check background tasks",
  ReadCommandOutput: "read the command output",
  SendCommandInput: "send input to the command",
  StopCommand: "stop the command",
  StartPreview: "publish the previews",
  ListPreviews: "check the previews",
  StopPreview: "unpublish the preview",
  RunCode: "run the code",
  PublishFiles: "publish the files",
  CommitChanges: "commit the changes",
  SubmitDraftPullRequest: "open the draft pull request",
  SubmitWorkspaceConfigurationPullRequest: "open the setup pull request",
  ListRepositories: "list the repositories",
  OpenRepository: "open the repository",
  CheckPullRequest: "check the pull request",
  GetWorkStatus: "check the work status",
};

export interface CodingLabelContext {
  part: CodingToolPart;
  path?: string;
  query?: string;
  settled: boolean;
}

export interface CodingLabelSegment {
  text: string;
  kind: "text" | "subject" | "phrase";
}

export const textSegment = (text: string): CodingLabelSegment => ({ text, kind: "text" });

export const subjectSegment = (text: string): CodingLabelSegment => ({ text, kind: "subject" });

export const phraseSegment = (text: string): CodingLabelSegment => ({ text, kind: "phrase" });

const subjectSentence = (
  lead: string,
  subject: string | undefined,
  fallback: string,
  closing: string,
): CodingLabelSegment[] =>
  subject
    ? [textSegment(lead), subjectSegment(subject), textSegment(closing)]
    : [textSegment(`${lead}${fallback}${closing}`)];

const FAILURE_REASONS: Record<string, string> = {
  ...BROWSER_FAILURE_REASONS,
  EDIT_TARGET_AMBIGUOUS: "The text to replace appears more than once.",
  EDIT_TARGET_NOT_FOUND: "The text to replace wasn't there.",
  EDIT_TARGETS_OVERLAP: "Two edits covered the same lines.",
  NOTHING_TO_COMMIT: "Nothing has changed since the last commit.",
  NO_PULL_REQUEST: "There's no draft pull request yet.",
  OUTPUT_LIMIT_EXCEEDED: "It produced too much output.",
  REPOSITORY_AMBIGUOUS: "Several repositories are open.",
  REPOSITORY_NOT_FOUND: "That repository wasn't found.",
  REPOSITORY_NOT_OPEN: "That repository isn't open.",
  SCREENSHOT_FAILED: "The browser could not complete the capture.",
  SETUP_FAILED: "The setup commands failed.",
  STALE_FILE: "The file changed since it was last read.",
  PERMISSION_DENIED: "The coding environment denied permission.",
  UNSUPPORTED_MEDIA: "That file isn't text.",
  ENVIRONMENT_UNAVAILABLE: "The coding environment isn't available. Try again.",
  INTERNAL_FAILURE: "The coding environment hit an error. Try again.",
  PATH_NOT_FOUND: "That path doesn't exist.",
  NOT_A_DIRECTORY: "That path isn't a directory.",
};

const notFoundLabel = (
  name: CodingToolName,
  action: string,
  path: string | undefined,
): CodingLabelSegment[] => {
  if (path && name === "ReadFile") {
    return [textSegment("No file at "), subjectSegment(path), textSegment(".")];
  }
  if (path && name === "ListFiles") {
    return [textSegment("No directory at "), subjectSegment(path), textSegment(".")];
  }

  return [textSegment(`Couldn't ${action}. ${FAILURE_REASONS.PATH_NOT_FOUND}`)];
};

const structuredFailureLabel = (
  error: CodingToolError,
  name: CodingToolName,
  action: string,
): CodingLabelSegment[] | undefined => {
  const path = error.path === undefined ? undefined : displayPath(error.path);

  if (error.code === "PATH_NOT_FOUND") return notFoundLabel(name, action, path);
  if (error.code === "NOT_A_DIRECTORY" && path) {
    return [subjectSegment(path), textSegment(" isn't a directory.")];
  }

  const reason = FAILURE_REASONS[error.code];

  return reason ? [textSegment(`Couldn't ${action}. ${reason}`)] : undefined;
};

const terminalFailureLabel = (
  part: CodingToolPart,
  name: CodingToolName,
): CodingLabelSegment[] | undefined => {
  const action = browserToolAction(part) ?? TOOL_ACTIONS[name];

  if (part.state === "output-denied") return [textSegment(`You declined to ${action}.`)];
  if (part.state !== "output-error") return;

  const structured = getCodingToolError(part);
  const structuredLabel = structured ? structuredFailureLabel(structured, name, action) : undefined;

  if (structuredLabel) return structuredLabel;
  if (part.errorText && /\b(?:timed?\s*out|timeout)\b/i.test(part.errorText)) {
    return [textSegment(`Timed out trying to ${action}. Try again.`)];
  }

  return [textSegment(`Couldn't ${action}. Try again.`)];
};

const readLabel = ({ path, settled }: CodingLabelContext) =>
  settled
    ? subjectSentence("Read ", path, "a file", ".")
    : subjectSentence("Reading ", path, "a file", ELLIPSIS);

const searchLabel = ({ query, settled }: CodingLabelContext) => {
  if (!query) {
    return [textSegment(settled ? "Searched files." : ongoingLabel("Searching files"))];
  }

  return settled
    ? [textSegment("Searched files for “"), subjectSegment(query), textSegment("”.")]
    : [textSegment("Searching files for “"), subjectSegment(query), textSegment(`”${ELLIPSIS}`)];
};

const mutationLabel = (context: CodingLabelContext, verb: string): CodingLabelSegment[] => {
  const output = getFileChangeOutput(context.part);

  if (output) return [textSegment(settledLabel(output.summary))];

  return subjectSentence(`${verb} `, context.path, "files", ELLIPSIS);
};

interface PublishedCountLabelOptions {
  get: (part: CodingToolPart) => ReadonlyArray<unknown> | undefined;
  ongoing: string;
  noun: string;
}

const publishedCountLabel =
  ({ get, ongoing, noun }: PublishedCountLabelOptions) =>
  ({ part, settled }: CodingLabelContext): CodingLabelSegment[] => {
    const published = settled ? get(part) : undefined;

    if (!published) return [textSegment(ongoingLabel(ongoing))];

    return [textSegment(`Published ${pluralize(published.length, noun)}.`)];
  };

const awaitTasksLabel = ({ part, settled }: CodingLabelContext): CodingLabelSegment[] => {
  if (!settled) return [textSegment(ongoingLabel("Waiting for background tasks"))];

  return [
    textSegment(
      getTasksOutput(part)?.allDone ? "Background tasks finished." : "Waited for background tasks.",
    ),
  ];
};

const commitLabel = ({ part }: CodingLabelContext): CodingLabelSegment[] => {
  const commit = getCommitOutput(part);

  if (!commit) return [textSegment(ongoingLabel("Committing changes"))];

  return [
    textSegment("Committed "),
    subjectSegment(commit.sha.slice(0, 7)),
    textSegment(`: ${commit.message}`),
  ];
};

const pullRequestLabel = ({ part, settled }: CodingLabelContext): CodingLabelSegment[] => {
  const status = getOutputStatus(part);

  if (status === "alreadyConfigured") return [textSegment("Repository is already configured.")];

  const pullRequest = getPullRequestOutput(part);

  if (!pullRequest) {
    return [
      textSegment(
        settled ? "Opened a draft pull request." : ongoingLabel("Opening a draft pull request"),
      ),
    ];
  }

  const number = subjectSegment(`#${pullRequest.number}`);
  const title = textSegment(`: ${pullRequest.title}`);

  if (status === "recreated") {
    return settled
      ? [textSegment("Opened new draft pull request "), number, title]
      : [textSegment("Opening new draft pull request "), number, textSegment(ELLIPSIS)];
  }
  if (status === "updated" && pullRequest.draft === false) {
    return settled
      ? [textSegment("Updated pull request "), number, title]
      : [textSegment("Updating pull request "), number, textSegment(ELLIPSIS)];
  }
  if (status === "updated") {
    return settled
      ? [textSegment("Updated draft pull request "), number, title]
      : [textSegment("Updating draft pull request "), number, textSegment(ELLIPSIS)];
  }

  return settled
    ? [textSegment("Opened draft pull request "), number, title]
    : [textSegment("Opening draft pull request "), number, textSegment(ELLIPSIS)];
};

const pullRequestStatusLabel = ({ part, settled }: CodingLabelContext): CodingLabelSegment[] => {
  const status = getPullRequestStatusOutput(part);

  if (!(settled && status)) return [textSegment(ongoingLabel("Checking the pull request"))];

  return [
    textSegment("Checked pull request "),
    subjectSegment(`#${status.number}`),
    textSegment(`. ${describePullRequestChecks(status)}`),
  ];
};

export interface RepositorySetupLabelOptions {
  fullName: string | undefined;
  state: RepositorySetupState | undefined;
}

export const repositorySetupLabelParts = ({
  fullName,
  state,
}: RepositorySetupLabelOptions): CodingLabelSegment[] => {
  switch (state) {
    case "running":
      return subjectSentence("Setting up ", fullName, "repository", ELLIPSIS);
    case "completed":
      return subjectSentence("Set up ", fullName, "repository", ".");
    case "failed":
      return subjectSentence("Couldn't set up ", fullName, "repository", ".");
    case "cancelled":
      return subjectSentence("Stopped setting up ", fullName, "repository", ".");
    case "lost":
      return subjectSentence("Lost track of setting up ", fullName, "repository", ".");
    default:
      return subjectSentence("Opened ", fullName, "repository", ".");
  }
};

const openRepositoryLabel = ({ part, settled }: CodingLabelContext): CodingLabelSegment[] => {
  const repository = getOpenedRepositoryOutput(part);
  const frozen = repository?.setup?.state === "completed" ? "completed" : undefined;

  return repositorySetupLabelParts({
    fullName: repository?.fullName,
    state: settled ? frozen : "running",
  });
};

const listFilesLabel = ({ path, settled }: CodingLabelContext): CodingLabelSegment[] => {
  const target = path === "." || path === undefined ? undefined : path;

  return settled
    ? subjectSentence("Listed ", target, "repository files", ".")
    : subjectSentence("Listing ", target, "repository files", ELLIPSIS);
};

const CODING_ACTIVITY_LABELS: Record<
  CodingToolName,
  (context: CodingLabelContext) => CodingLabelSegment[]
> = {
  ...BROWSER_ACTIVITY_LABELS,
  ...RETIRED_ACTIVITY_LABELS,
  ListRepositories: () => [],
  OpenRepository: openRepositoryLabel,
  ListFiles: listFilesLabel,
  ReadFile: readLabel,
  DownloadAsset: ({ settled }) => [
    textSegment(settled ? "Downloaded an attachment." : ongoingLabel("Downloading an attachment")),
  ],
  SearchFiles: searchLabel,
  GitStatus: ({ settled }) => [
    textSegment(settled ? "Checked Git status." : ongoingLabel("Checking Git status")),
  ],
  GitDiff: ({ settled }) => [
    textSegment(settled ? "Reviewed changes." : ongoingLabel("Reviewing changes")),
  ],
  EditFile: (context) => mutationLabel(context, "Editing"),
  CreateFile: (context) => mutationLabel(context, "Creating"),
  DeleteFile: (context) => mutationLabel(context, "Deleting"),
  RunCommand: ({ settled }) => [
    textSegment(settled ? "Ran command." : ongoingLabel("Running command")),
  ],
  StartCommand: ({ settled }) => [
    textSegment(settled ? "Ran command." : ongoingLabel("Running command")),
  ],
  CheckCommand: ({ settled }) => [
    textSegment(settled ? "Checked the command." : ongoingLabel("Checking the command")),
  ],
  AwaitTasks: awaitTasksLabel,
  CheckTasks: ({ settled }) => [
    textSegment(settled ? "Checked background tasks." : ongoingLabel("Checking background tasks")),
  ],
  ReadCommandOutput: ({ settled }) => [
    textSegment(settled ? "Read command output." : ongoingLabel("Reading command output")),
  ],
  SendCommandInput: ({ settled }) => [
    textSegment(settled ? "Sent command input." : ongoingLabel("Sending command input")),
  ],
  StopCommand: ({ settled }) => [
    textSegment(settled ? "Stopped the command." : ongoingLabel("Stopping the command")),
  ],
  StartPreview: publishedCountLabel({
    get: getStartedPreviews,
    ongoing: "Publishing previews",
    noun: "preview",
  }),
  ListPreviews: ({ settled }) => [
    textSegment(settled ? "Checked the previews." : ongoingLabel("Checking the previews")),
  ],
  StopPreview: ({ settled }) => [
    textSegment(settled ? "Unpublished the preview." : ongoingLabel("Unpublishing the preview")),
  ],
  RunCode: ({ settled }) => [
    textSegment(settled ? "Ran command." : ongoingLabel("Running command")),
  ],
  PublishFiles: publishedCountLabel({
    get: getPublishedFiles,
    ongoing: "Publishing files",
    noun: "file",
  }),
  CommitChanges: commitLabel,
  SubmitDraftPullRequest: pullRequestLabel,
  CheckPullRequest: pullRequestStatusLabel,
  SubmitWorkspaceConfigurationPullRequest: pullRequestLabel,
  GetWorkStatus: ({ settled }) => [
    textSegment(settled ? "Checked work status." : ongoingLabel("Checking work status")),
  ],
};

export const getCodingActivityLabelParts = (part: CodingToolPart): CodingLabelSegment[] => {
  const name = getCodingToolName(part);
  const failed = terminalFailureLabel(part, name);

  if (failed) return failed;

  const path = displayInputPath(part);
  const query = getInputQuery(part);
  const settled = part.state === "output-available" && !part.preliminary;

  return CODING_ACTIVITY_LABELS[name]({ part, path, query, settled });
};

export const getCodingActivityLabel = (part: CodingToolPart) =>
  getCodingActivityLabelParts(part)
    .map(({ text }) => text)
    .join("");
