import type { CodingToolName, CodingToolPart, RepositorySetupState } from "./codingActivity";
import { m } from "@reintersect/copy/messages";
import { Option, Schema } from "effect";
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
  getOutputBranch,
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
import { ELLIPSIS, lowerFirst, ongoingLabel, settledLabel } from "./sentence";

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
    name === "CheckPullRequest" ||
    name === "MarkPullRequestReady" ||
    name === "ClosePullRequest"
  ) {
    return { type: "pullRequest" };
  }
  if (name === "ReadFile") return { type: "bookOpen" };
  if (name === "ListFiles") return { type: "folderOpen" };
  if (name === "SearchFiles") return { type: "folderSearch" };
  if (name === "EditFile") return { type: "pencil" };
  if (name === "PublishFiles" || name === "CaptureScreenshot") return { type: "upload" };
  if (
    name === "CreateFile" ||
    name === "WriteFile" ||
    name === "DeleteFile" ||
    name === "DownloadAsset"
  ) {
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
  ListFiles: m.agents_activity_coding_action_list_files(),
  ReadFile: m.agents_activity_coding_action_read_file(),
  DownloadAsset: m.agents_activity_coding_action_download_asset(),
  SearchFiles: m.agents_activity_coding_action_search_files(),
  GitStatus: m.agents_activity_coding_action_git_status(),
  GitDiff: m.agents_activity_coding_action_git_diff(),
  EditFile: m.agents_activity_coding_action_edit_file(),
  CreateFile: m.agents_activity_coding_action_create_file(),
  WriteFile: m.agents_activity_coding_action_edit_file(),
  DeleteFile: m.agents_activity_coding_action_delete_file(),
  RunCommand: m.agents_activity_coding_action_run_command(),
  StartCommand: m.agents_activity_coding_action_start_command(),
  CheckCommand: m.agents_activity_coding_action_check_command(),
  AwaitTasks: m.agents_activity_coding_action_await_tasks(),
  CheckTasks: m.agents_activity_coding_action_check_tasks(),
  ReadCommandOutput: m.agents_activity_coding_action_read_command_output(),
  SendCommandInput: m.agents_activity_coding_action_send_command_input(),
  StopCommand: m.agents_activity_coding_action_stop_command(),
  StartPreview: m.agents_activity_coding_action_start_preview(),
  ListPreviews: m.agents_activity_coding_action_list_previews(),
  ShowPreview: m.agents_activity_coding_action_show_preview(),
  StopPreview: m.agents_activity_coding_action_stop_preview(),
  RunCode: m.agents_activity_coding_action_run_code(),
  PublishFiles: m.agents_activity_coding_action_publish_files(),
  CommitChanges: m.agents_activity_coding_action_commit_changes(),
  SubmitDraftPullRequest: m.agents_activity_coding_action_submit_draft_pull_request(),
  SubmitWorkspaceConfigurationPullRequest:
    m.agents_activity_coding_action_submit_workspace_configuration_pull_request(),
  ListRepositories: m.agents_activity_coding_action_list_repositories(),
  OpenRepository: m.agents_activity_coding_action_open_repository(),
  CheckPullRequest: m.agents_activity_coding_action_check_pull_request(),
  MarkPullRequestReady: m.agents_activity_coding_action_mark_pull_request_ready(),
  ClosePullRequest: m.agents_activity_coding_action_close_pull_request(),
  GetWorkStatus: m.agents_activity_coding_action_get_work_status(),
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
  EDIT_TARGET_AMBIGUOUS: m.agents_activity_coding_failure_edit_target_ambiguous(),
  EDIT_TARGET_NOT_FOUND: m.agents_activity_coding_failure_edit_target_not_found(),
  EDIT_TARGETS_OVERLAP: m.agents_activity_coding_failure_edit_targets_overlap(),
  NOTHING_TO_COMMIT: m.agents_activity_coding_failure_nothing_to_commit(),
  NO_PULL_REQUEST: m.agents_activity_coding_failure_no_pull_request(),
  OUTPUT_LIMIT_EXCEEDED: m.agents_activity_coding_failure_output_limit_exceeded(),
  REPOSITORY_AMBIGUOUS: m.agents_activity_coding_failure_repository_ambiguous(),
  REPOSITORY_NOT_FOUND: m.agents_activity_coding_failure_repository_not_found(),
  REPOSITORY_NOT_OPEN: m.agents_activity_coding_failure_repository_not_open(),
  SCREENSHOT_FAILED: m.agents_activity_coding_failure_screenshot_failed(),
  SETUP_FAILED: m.agents_activity_coding_failure_setup_failed(),
  STALE_FILE: m.agents_activity_coding_failure_stale_file(),
  PERMISSION_DENIED: m.agents_activity_coding_failure_permission_denied(),
  UNSUPPORTED_MEDIA: m.agents_activity_coding_failure_unsupported_media(),
  ENVIRONMENT_UNAVAILABLE: m.agents_activity_coding_failure_environment_unavailable(),
  INTERNAL_FAILURE: m.agents_activity_coding_failure_internal_failure(),
  PATH_NOT_FOUND: m.agents_activity_coding_failure_path_not_found(),
  NOT_A_DIRECTORY: m.agents_activity_coding_failure_not_a_directory(),
};

const notFoundLabel = (
  name: CodingToolName,
  action: string,
  path: string | undefined,
): CodingLabelSegment[] => {
  if (path && name === "ReadFile") {
    return [
      textSegment(m.agents_activity_coding_no_file_at()),
      subjectSegment(path),
      textSegment("."),
    ];
  }
  if (path && name === "ListFiles") {
    return [
      textSegment(m.agents_activity_coding_no_directory_at()),
      subjectSegment(path),
      textSegment("."),
    ];
  }

  return [
    textSegment(
      m.agents_activity_coding_failed_with_reason({
        action,
        reason: m.agents_activity_coding_failure_path_not_found(),
      }),
    ),
  ];
};

const structuredFailureLabel = (
  error: NonNullable<ReturnType<typeof getCodingToolError>>,
  name: CodingToolName,
  action: string,
): CodingLabelSegment[] | undefined => {
  const path = error.path === undefined ? undefined : displayPath(error.path);

  if (error.code === "PATH_NOT_FOUND") return notFoundLabel(name, action, path);
  if (error.code === "NOT_A_DIRECTORY" && path) {
    return [
      subjectSegment(path),
      textSegment(m.agents_activity_coding_is_not_a_directory_suffix()),
    ];
  }

  const reason = FAILURE_REASONS[error.code];

  return reason
    ? [textSegment(m.agents_activity_coding_failed_with_reason({ action, reason }))]
    : undefined;
};

const terminalFailureLabel = (
  part: CodingToolPart,
  name: CodingToolName,
): CodingLabelSegment[] | undefined => {
  const action = browserToolAction(part) ?? TOOL_ACTIONS[name];

  if (part.state === "output-denied") {
    return [textSegment(m.agents_activity_coding_declined({ action }))];
  }
  if (part.state !== "output-error") return;

  const structured = getCodingToolError(part);
  const structuredLabel = structured ? structuredFailureLabel(structured, name, action) : undefined;
  const failureText = structured?.message ?? part.errorText;

  if (structuredLabel) return structuredLabel;
  if (failureText && /\b(?:timed?\s*out|timeout)\b/i.test(failureText)) {
    return [textSegment(m.agents_activity_coding_timed_out({ action }))];
  }

  return [textSegment(m.agents_activity_coding_failed({ action }))];
};

const readLabel = ({ path, settled }: CodingLabelContext) =>
  settled
    ? subjectSentence(
        m.agents_activity_coding_read_lead(),
        path,
        m.agents_activity_coding_a_file(),
        ".",
      )
    : subjectSentence(
        m.agents_activity_coding_reading_lead(),
        path,
        m.agents_activity_coding_a_file(),
        ELLIPSIS,
      );

const searchLabel = ({ query, settled }: CodingLabelContext) => {
  if (!query) {
    return [
      textSegment(
        settled
          ? m.agents_activity_coding_searched_files()
          : ongoingLabel(m.agents_activity_coding_searching_files()),
      ),
    ];
  }

  return settled
    ? [
        textSegment(m.agents_activity_coding_searched_files_for_lead()),
        subjectSegment(query),
        textSegment("”."),
      ]
    : [
        textSegment(m.agents_activity_coding_searching_files_for_lead()),
        subjectSegment(query),
        textSegment(`”${ELLIPSIS}`),
      ];
};

const mutationLabel = (context: CodingLabelContext, verb: string): CodingLabelSegment[] => {
  const output = getFileChangeOutput(context.part);

  if (output) return [textSegment(settledLabel(output.summary))];

  return subjectSentence(`${verb} `, context.path, m.agents_activity_coding_files(), ELLIPSIS);
};

interface PublishedCountLabelOptions {
  get: (part: CodingToolPart) => ReadonlyArray<unknown> | undefined;
  ongoing: string;
  published: (inputs: { count: number }) => string;
}

const publishedCountLabel =
  ({ get, ongoing, published }: PublishedCountLabelOptions) =>
  ({ part, settled }: CodingLabelContext): CodingLabelSegment[] => {
    const items = settled ? get(part) : undefined;

    if (!items) return [textSegment(ongoingLabel(ongoing))];

    return [textSegment(published({ count: items.length }))];
  };

const awaitTasksLabel = ({ part, settled }: CodingLabelContext): CodingLabelSegment[] => {
  if (!settled) {
    return [textSegment(ongoingLabel(m.agents_activity_coding_waiting_for_background_tasks()))];
  }

  return [
    textSegment(
      getTasksOutput(part)?.allDone
        ? m.agents_activity_coding_background_tasks_finished()
        : m.agents_activity_coding_waited_for_background_tasks(),
    ),
  ];
};

const commitLabel = ({ part }: CodingLabelContext): CodingLabelSegment[] => {
  const commit = getCommitOutput(part);

  if (!commit) return [textSegment(ongoingLabel(m.agents_activity_coding_committing_changes()))];

  return [
    textSegment(m.agents_activity_coding_committed_lead()),
    subjectSegment(commit.sha.slice(0, 7)),
    textSegment(`: ${commit.message}`),
  ];
};

const pullRequestLabel = ({ part, settled }: CodingLabelContext): CodingLabelSegment[] => {
  const status = getOutputStatus(part);

  if (status === "alreadyConfigured") {
    return [textSegment(m.agents_activity_coding_repository_already_configured())];
  }

  const pullRequest = getPullRequestOutput(part);

  if (!pullRequest) {
    return [
      textSegment(
        settled
          ? m.agents_activity_coding_opened_a_draft_pull_request()
          : ongoingLabel(m.agents_activity_coding_opening_a_draft_pull_request()),
      ),
    ];
  }

  const number = subjectSegment(`#${pullRequest.number}`);
  const title = textSegment(`: ${pullRequest.title}`);

  if (status === "recreated") {
    return settled
      ? [textSegment(m.agents_activity_coding_opened_new_draft_pull_request_lead()), number, title]
      : [
          textSegment(m.agents_activity_coding_opening_new_draft_pull_request_lead()),
          number,
          textSegment(ELLIPSIS),
        ];
  }
  if (status === "updated" && pullRequest.draft === false) {
    return settled
      ? [textSegment(m.agents_activity_coding_updated_pull_request_lead()), number, title]
      : [
          textSegment(m.agents_activity_coding_updating_pull_request_lead()),
          number,
          textSegment(ELLIPSIS),
        ];
  }
  if (status === "updated") {
    return settled
      ? [textSegment(m.agents_activity_coding_updated_draft_pull_request_lead()), number, title]
      : [
          textSegment(m.agents_activity_coding_updating_draft_pull_request_lead()),
          number,
          textSegment(ELLIPSIS),
        ];
  }

  return settled
    ? [textSegment(m.agents_activity_coding_opened_draft_pull_request_lead()), number, title]
    : [
        textSegment(m.agents_activity_coding_opening_draft_pull_request_lead()),
        number,
        textSegment(ELLIPSIS),
      ];
};

const submitDraftPullRequestLabel = (context: CodingLabelContext): CodingLabelSegment[] =>
  getOutputStatus(context.part) === "initialCommit"
    ? subjectSentence(
        m.agents_activity_coding_pushed_first_commit_lead(),
        getOutputBranch(context.part),
        m.agents_activity_coding_default_branch_noun(),
        ".",
      )
    : pullRequestLabel(context);

const pullRequestStatusLabel = ({ part, settled }: CodingLabelContext): CodingLabelSegment[] => {
  const status = getPullRequestStatusOutput(part);

  if (!(settled && status)) {
    return [textSegment(ongoingLabel(m.agents_activity_coding_checking_pull_request()))];
  }

  return [
    textSegment(m.agents_activity_coding_checked_pull_request_lead()),
    subjectSegment(`#${status.number}`),
    textSegment(`. ${describePullRequestChecks(status)}`),
  ];
};

const PullRequestNumberOutput = Schema.Struct({ number: Schema.Number });

interface PullRequestLifecycleLabelOptions {
  ongoing: string;
  lead: string;
  suffix: string;
}

const pullRequestLifecycleLabel =
  ({ ongoing, lead, suffix }: PullRequestLifecycleLabelOptions) =>
  ({ part, settled }: CodingLabelContext): CodingLabelSegment[] => {
    const pullRequest = Schema.decodeUnknownOption(PullRequestNumberOutput)(part.output);

    if (!settled || Option.isNone(pullRequest)) return [textSegment(ongoingLabel(ongoing))];

    return [textSegment(lead), subjectSegment(`#${pullRequest.value.number}`), textSegment(suffix)];
  };

export interface RepositorySetupLabelOptions {
  fullName: string | undefined;
  state: RepositorySetupState | undefined;
}

export const repositorySetupLabelParts = ({
  fullName,
  state,
}: RepositorySetupLabelOptions): CodingLabelSegment[] => {
  const repository = m.common_labels_repository_noun();

  switch (state) {
    case "running":
      return subjectSentence(
        m.agents_activity_coding_setting_up_lead(),
        fullName,
        repository,
        ELLIPSIS,
      );
    case "completed":
      return subjectSentence(m.agents_activity_coding_set_up_lead(), fullName, repository, ".");
    case "failed":
      return subjectSentence(
        m.agents_activity_coding_couldnt_set_up_lead(),
        fullName,
        repository,
        ".",
      );
    case "cancelled":
      return subjectSentence(
        m.agents_activity_coding_stopped_setting_up_lead(),
        fullName,
        repository,
        ".",
      );
    case "lost":
      return subjectSentence(
        m.agents_activity_coding_lost_track_of_setting_up_lead(),
        fullName,
        repository,
        ".",
      );
    default:
      return subjectSentence(m.agents_activity_coding_opened_lead(), fullName, repository, ".");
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
    ? subjectSentence(
        m.agents_activity_coding_listed_lead(),
        target,
        m.agents_activity_coding_repository_files(),
        ".",
      )
    : subjectSentence(
        m.agents_activity_coding_listing_lead(),
        target,
        m.agents_activity_coding_repository_files(),
        ELLIPSIS,
      );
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
    textSegment(
      settled
        ? m.agents_activity_coding_downloaded_an_attachment()
        : ongoingLabel(m.agents_activity_coding_downloading_an_attachment()),
    ),
  ],
  SearchFiles: searchLabel,
  GitStatus: ({ settled }) => [
    textSegment(
      settled
        ? m.agents_activity_coding_checked_git_status()
        : ongoingLabel(m.agents_activity_coding_checking_git_status()),
    ),
  ],
  GitDiff: ({ settled }) => [
    textSegment(
      settled
        ? m.agents_activity_coding_reviewed_changes()
        : ongoingLabel(m.agents_activity_coding_reviewing_changes()),
    ),
  ],
  EditFile: (context) => mutationLabel(context, m.agents_activity_coding_editing()),
  CreateFile: (context) => mutationLabel(context, m.agents_activity_coding_creating()),
  WriteFile: (context) => mutationLabel(context, m.agents_activity_coding_editing()),
  DeleteFile: (context) => mutationLabel(context, m.agents_activity_coding_deleting()),
  RunCommand: ({ settled }) => [
    textSegment(
      settled
        ? m.agents_activity_coding_ran_command()
        : ongoingLabel(m.agents_activity_coding_running_command()),
    ),
  ],
  StartCommand: ({ settled }) => [
    textSegment(
      settled
        ? m.agents_activity_coding_ran_command()
        : ongoingLabel(m.agents_activity_coding_running_command()),
    ),
  ],
  CheckCommand: ({ settled }) => [
    textSegment(
      settled
        ? m.agents_activity_coding_checked_the_command()
        : ongoingLabel(m.agents_activity_coding_checking_the_command()),
    ),
  ],
  AwaitTasks: awaitTasksLabel,
  CheckTasks: ({ settled }) => [
    textSegment(
      settled
        ? m.agents_activity_coding_checked_background_tasks()
        : ongoingLabel(m.agents_activity_coding_checking_background_tasks()),
    ),
  ],
  ReadCommandOutput: ({ settled }) => [
    textSegment(
      settled
        ? m.agents_activity_coding_read_command_output()
        : ongoingLabel(m.agents_activity_coding_reading_command_output()),
    ),
  ],
  SendCommandInput: ({ settled }) => [
    textSegment(
      settled
        ? m.agents_activity_coding_sent_command_input()
        : ongoingLabel(m.agents_activity_coding_sending_command_input()),
    ),
  ],
  StopCommand: ({ settled }) => [
    textSegment(
      settled
        ? m.agents_activity_coding_stopped_the_command()
        : ongoingLabel(m.agents_activity_coding_stopping_the_command()),
    ),
  ],
  StartPreview: publishedCountLabel({
    get: getStartedPreviews,
    ongoing: m.agents_activity_coding_publishing_previews(),
    published: m.agents_activity_coding_published_previews,
  }),
  ListPreviews: ({ settled }) => [
    textSegment(
      settled
        ? m.agents_activity_coding_checked_the_previews()
        : ongoingLabel(m.agents_activity_coding_checking_the_previews()),
    ),
  ],
  ShowPreview: ({ settled }) => [
    textSegment(
      settled
        ? m.agents_activity_coding_showed_the_preview()
        : ongoingLabel(m.agents_activity_coding_showing_the_preview()),
    ),
  ],
  StopPreview: ({ settled }) => [
    textSegment(
      settled
        ? m.agents_activity_coding_unpublished_the_preview()
        : ongoingLabel(m.agents_activity_coding_unpublishing_the_preview()),
    ),
  ],
  RunCode: ({ settled }) => [
    textSegment(
      settled
        ? m.agents_activity_coding_ran_command()
        : ongoingLabel(m.agents_activity_coding_running_command()),
    ),
  ],
  PublishFiles: publishedCountLabel({
    get: getPublishedFiles,
    ongoing: m.agents_activity_coding_publishing_files(),
    published: m.agents_activity_coding_published_files,
  }),
  CommitChanges: commitLabel,
  SubmitDraftPullRequest: submitDraftPullRequestLabel,
  CheckPullRequest: pullRequestStatusLabel,
  MarkPullRequestReady: pullRequestLifecycleLabel({
    ongoing: m.agents_activity_coding_marking_pull_request_ready(),
    lead: m.agents_activity_coding_marked_pull_request_ready_lead(),
    suffix: m.agents_activity_coding_marked_pull_request_ready_suffix(),
  }),
  ClosePullRequest: pullRequestLifecycleLabel({
    ongoing: m.agents_activity_coding_closing_pull_request(),
    lead: m.agents_activity_coding_closed_pull_request_lead(),
    suffix: ".",
  }),
  SubmitWorkspaceConfigurationPullRequest: pullRequestLabel,
  GetWorkStatus: ({ settled }) => [
    textSegment(
      settled
        ? m.agents_activity_coding_checked_work_status()
        : ongoingLabel(m.agents_activity_coding_checking_work_status()),
    ),
  ],
};

const stoppedLabel = (ongoing: ReadonlyArray<CodingLabelSegment>): CodingLabelSegment[] => {
  const lastIndex = ongoing.length - 1;

  return [
    textSegment(m.agents_activity_step_stopped_lead()),
    ...ongoing.map((segment, index) => {
      const lead = index === 0 && segment.kind === "text" ? lowerFirst(segment.text) : segment.text;
      const text = index === lastIndex && lead.endsWith(ELLIPSIS) ? `${lead.slice(0, -1)}.` : lead;

      return { ...segment, text };
    }),
  ];
};

export const getCodingActivityLabelParts = (part: CodingToolPart): CodingLabelSegment[] => {
  const name = getCodingToolName(part);
  const path = displayInputPath(part);
  const query = getInputQuery(part);

  if (part.stopped === true) {
    return stoppedLabel(CODING_ACTIVITY_LABELS[name]({ part, path, query, settled: false }));
  }

  const failed = terminalFailureLabel(part, name);

  if (failed) return failed;

  const settled = part.state === "output-available" && !part.preliminary;

  return CODING_ACTIVITY_LABELS[name]({ part, path, query, settled });
};

export const getCodingActivityLabel = (part: CodingToolPart) =>
  getCodingActivityLabelParts(part)
    .map(({ text }) => text)
    .join("");
