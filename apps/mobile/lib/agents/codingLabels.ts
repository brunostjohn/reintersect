import type { ActivityIconName, CodingLabelSource, LabelSegment } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Option, Predicate, Schema } from "effect";
import {
  activityOf,
  ELLIPSIS,
  lowerFirst,
  ongoingLabel,
  plainActivity,
  subjectSegment,
  textSegment,
} from "./activityLabels";
import { codingTodoActivity } from "./codingTodoLabels";
import { displayPath } from "./displayPath";

interface LabelContext {
  readonly part: CodingLabelSource;
  readonly path?: string;
  readonly query?: string;
  readonly settled: boolean;
}

interface CodingLabel {
  readonly icon: ActivityIconName;
  readonly action: () => string;
  readonly parts: (context: LabelContext) => LabelSegment[];
}

const COMMAND_LABEL_MAX_LENGTH = 120;

const WHITESPACE_RUN = /\s+/gu;

const CommandFields = Schema.Struct({
  command: Schema.String,
  status: Schema.optional(Schema.String),
});

const PullRequestNumber = Schema.Struct({ number: Schema.Number });

const stringField = (value: unknown, key: string) =>
  Predicate.isRecord(value) && Predicate.isString(value[key]) ? value[key] : undefined;

const plain = (text: string) => [textSegment(text)];

const settledOr =
  (settled: () => string, ongoing: () => string) =>
  ({ settled: done }: LabelContext) =>
    plain(done ? settled() : ongoingLabel(ongoing()));

const subjectSentence = (
  lead: string,
  subject: string | undefined,
  fallback: string,
  end: string,
) =>
  subject === undefined
    ? [textSegment(`${lead}${fallback}${end}`)]
    : [textSegment(lead), subjectSegment(subject), textSegment(end)];

export const commandLabel = (command: string) => {
  const oneLine = command.trim().replace(WHITESPACE_RUN, " ");

  if (oneLine.length <= COMMAND_LABEL_MAX_LENGTH) return oneLine;

  const clipped = oneLine.slice(0, COMMAND_LABEL_MAX_LENGTH);
  const wordEnd = clipped.lastIndexOf(" ");

  return `${(wordEnd > 0 ? clipped.slice(0, wordEnd) : clipped).trimEnd()}${ELLIPSIS}`;
};

const commandParts = ({ part, settled }: LabelContext) => {
  const fields =
    Option.getOrUndefined(Schema.decodeUnknownOption(CommandFields)(part.output)) ??
    Option.getOrUndefined(Schema.decodeUnknownOption(CommandFields)(part.input));

  if (fields === undefined)
    return plain(
      settled
        ? m.agents_activity_coding_ran_command()
        : ongoingLabel(m.agents_activity_coding_running_command()),
    );

  const subject = subjectSegment(commandLabel(fields.command));

  if (!settled)
    return [textSegment(m.agents_activity_command_running_lead()), subject, textSegment(ELLIPSIS)];
  if (fields.status === "failed")
    return [textSegment(m.agents_activity_command_failed_lead()), subject, textSegment(".")];
  if (fields.status === "cancelled")
    return [textSegment(m.agents_activity_command_stopped_lead()), subject, textSegment(".")];

  return [textSegment(m.agents_activity_command_ran_lead()), subject, textSegment(".")];
};

const mutationParts =
  (verb: () => string, settledVerb: () => string) =>
  ({ path, settled }: LabelContext) =>
    settled
      ? subjectSentence(`${settledVerb()} `, path, m.agents_activity_coding_files(), ".")
      : subjectSentence(`${verb()} `, path, m.agents_activity_coding_files(), ELLIPSIS);

const searchParts = ({ query, settled }: LabelContext) => {
  if (query === undefined)
    return plain(
      settled
        ? m.agents_activity_coding_searched_files()
        : ongoingLabel(m.agents_activity_coding_searching_files()),
    );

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

const pullRequestParts =
  (ongoing: () => string, lead: () => string, suffix: () => string) =>
  ({ part, settled }: LabelContext) =>
    Option.match(Schema.decodeUnknownOption(PullRequestNumber)(part.output), {
      onNone: () => plain(ongoingLabel(ongoing())),
      onSome: ({ number }) =>
        settled
          ? [textSegment(lead()), subjectSegment(`#${number}`), textSegment(suffix())]
          : plain(ongoingLabel(ongoing())),
    });

const LABELS: Readonly<Record<string, CodingLabel>> = {
  ReadFile: {
    icon: "bookOpen",
    action: m.agents_activity_coding_action_read_file,
    parts: ({ path, settled }) =>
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
          ),
  },
  ListFiles: {
    icon: "folderOpen",
    action: m.agents_activity_coding_action_list_files,
    parts: ({ path, settled }) => {
      const target = path === "." ? undefined : path;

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
    },
  },
  SearchFiles: {
    icon: "folderSearch",
    action: m.agents_activity_coding_action_search_files,
    parts: searchParts,
  },
  EditFile: {
    icon: "pencil",
    action: m.agents_activity_coding_action_edit_file,
    parts: mutationParts(m.agents_activity_coding_editing, m.agents_activity_file_edited),
  },
  WriteFile: {
    icon: "file",
    action: m.agents_activity_coding_action_edit_file,
    parts: mutationParts(m.agents_activity_coding_editing, m.agents_activity_file_edited),
  },
  CreateFile: {
    icon: "file",
    action: m.agents_activity_coding_action_create_file,
    parts: mutationParts(m.agents_activity_coding_creating, m.agents_activity_file_created),
  },
  DeleteFile: {
    icon: "file",
    action: m.agents_activity_coding_action_delete_file,
    parts: mutationParts(m.agents_activity_coding_deleting, m.agents_activity_file_deleted),
  },
  RunCommand: {
    icon: "terminal",
    action: m.agents_activity_coding_action_run_command,
    parts: commandParts,
  },
  StartCommand: {
    icon: "terminal",
    action: m.agents_activity_coding_action_start_command,
    parts: commandParts,
  },
  RunCode: {
    icon: "terminal",
    action: m.agents_activity_coding_action_run_code,
    parts: commandParts,
  },
  GitStatus: {
    icon: "git",
    action: m.agents_activity_coding_action_git_status,
    parts: settledOr(
      m.agents_activity_coding_checked_git_status,
      m.agents_activity_coding_checking_git_status,
    ),
  },
  GitDiff: {
    icon: "git",
    action: m.agents_activity_coding_action_git_diff,
    parts: settledOr(
      m.agents_activity_coding_reviewed_changes,
      m.agents_activity_coding_reviewing_changes,
    ),
  },
  ShowPreview: {
    icon: "check",
    action: m.agents_activity_coding_action_show_preview,
    parts: settledOr(
      m.agents_activity_coding_showed_the_preview,
      m.agents_activity_coding_showing_the_preview,
    ),
  },
  StopPreview: {
    icon: "check",
    action: m.agents_activity_coding_action_stop_preview,
    parts: settledOr(
      m.agents_activity_coding_unpublished_the_preview,
      m.agents_activity_coding_unpublishing_the_preview,
    ),
  },
  ListPreviews: {
    icon: "check",
    action: m.agents_activity_coding_action_list_previews,
    parts: settledOr(
      m.agents_activity_coding_checked_the_previews,
      m.agents_activity_coding_checking_the_previews,
    ),
  },
  MarkPullRequestReady: {
    icon: "pullRequest",
    action: m.agents_activity_coding_action_mark_pull_request_ready,
    parts: pullRequestParts(
      m.agents_activity_coding_marking_pull_request_ready,
      m.agents_activity_coding_marked_pull_request_ready_lead,
      m.agents_activity_coding_marked_pull_request_ready_suffix,
    ),
  },
  ClosePullRequest: {
    icon: "pullRequest",
    action: m.agents_activity_coding_action_close_pull_request,
    parts: pullRequestParts(
      m.agents_activity_coding_closing_pull_request,
      m.agents_activity_coding_closed_pull_request_lead,
      () => ".",
    ),
  },
};

const stoppedParts = (ongoing: readonly LabelSegment[]) =>
  Array.map(ongoing, (segment, index) => {
    const lead = index === 0 && segment.kind === "text" ? lowerFirst(segment.text) : segment.text;
    const text =
      index === ongoing.length - 1 && lead.endsWith(ELLIPSIS) ? `${lead.slice(0, -1)}.` : lead;

    return { ...segment, text };
  });

export const codingToolName = (part: Pick<CodingLabelSource, "type">) =>
  part.type.slice("tool-".length);

export const hasCodingLabel = (part: Pick<CodingLabelSource, "type">) =>
  Object.hasOwn(LABELS, codingToolName(part)) || codingToolName(part) === "TodoWrite";

const inputPath = (part: CodingLabelSource) =>
  stringField(part.input, "path") ?? stringField(part.input, "filePath");

export const codingActivity = (part: CodingLabelSource) => {
  const name = codingToolName(part);

  if (name === "TodoWrite") return codingTodoActivity(part);

  const label = LABELS[name];

  if (label === undefined) return undefined;
  if (part.state === "output-denied")
    return plainActivity("ban", m.agents_activity_coding_declined({ action: label.action() }));
  if (part.state === "output-error" && part.stopped !== true)
    return plainActivity("alert", m.agents_activity_coding_failed({ action: label.action() }));

  const path = Option.getOrUndefined(Option.map(Option.fromNullable(inputPath(part)), displayPath));
  const query = stringField(part.input, "query") ?? stringField(part.input, "pattern");
  const context = { part, path, query, settled: part.state === "output-available" };

  if (part.stopped === true)
    return activityOf("ban", [
      textSegment(m.agents_activity_step_stopped_lead()),
      ...stoppedParts(label.parts({ ...context, settled: false })),
    ]);

  return activityOf(label.icon, label.parts(context));
};
