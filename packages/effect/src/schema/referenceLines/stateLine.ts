import type {
  ExternalReferenceDetails,
  GithubIssueReferenceDetails,
  GithubJobReferenceDetails,
  GithubPullRequestReferenceDetails,
  GithubRunReferenceDetails,
  LinearCycleDetails,
  LinearProjectDetails,
  LinearReferenceDetails,
  ReintersectPostReferenceDetails,
} from "#schema/externalReferences/index";
import { Match } from "effect";
import {
  DAY_MS,
  dateLabel,
  daysBetween,
  durationLabel,
  parseCalendarDate,
  parseTimestamp,
  plural,
  relativeTimeLabel,
} from "./format";

export type StateLineTone = "neutral" | "progress" | "success" | "failure" | "warning";

export interface StateLine {
  readonly text: string;
  readonly tone: StateLineTone;
  readonly live: boolean;
  readonly since: Date | null;
}

interface Segment {
  readonly text: string;
  readonly tone: StateLineTone;
  readonly live: boolean;
}

type GithubRun = typeof GithubRunReferenceDetails.Type;
type GithubJob = typeof GithubJobReferenceDetails.Type;
type GithubPullRequest = typeof GithubPullRequestReferenceDetails.Type;
type GithubIssue = typeof GithubIssueReferenceDetails.Type;
type ReintersectPost = typeof ReintersectPostReferenceDetails.Type;

const TONE_RANK = {
  neutral: 0,
  success: 1,
  progress: 2,
  warning: 3,
  failure: 4,
} satisfies Record<StateLineTone, number>;

const FAILED_CONCLUSIONS: ReadonlyArray<string> = ["failure", "timed_out", "startup_failure"];
const CLOSED_LINEAR_STATUS_TYPES: ReadonlyArray<string> = ["completed", "canceled"];
const CLOSED_LINEAR_PROJECT_STATES: ReadonlyArray<string> = ["completed", "canceled", "cancelled"];

const segment = (text: string, tone: StateLineTone, live = false) => ({ text, tone, live });

const lineOf = (segments: ReadonlyArray<Segment>, since: Date | null) => {
  if (segments.length === 0) return null;

  return {
    text: segments.map((part) => part.text).join(" · "),
    tone: segments.reduce<StateLineTone>(
      (tone, part) => (TONE_RANK[part.tone] > TONE_RANK[tone] ? part.tone : tone),
      "neutral",
    ),
    live: segments.some((part) => part.live),
    since,
  };
};

const relativeSuffix = (value: string | null | undefined, now: Date) => {
  const date = parseTimestamp(value);

  return date === null ? "" : ` ${relativeTimeLabel(date, now)}`;
};

const percentOf = (progress: number) => `${Math.round(progress * 100)}% done`;

const capitalized = (value: string) => `${value.charAt(0).toUpperCase()}${value.slice(1)}`;

const elapsedMs = (startedAt: string | null, completedAt: string | null) => {
  const started = parseTimestamp(startedAt);
  const completed = parseTimestamp(completedAt);

  return started === null || completed === null
    ? null
    : Math.max(0, completed.getTime() - started.getTime());
};

interface CompletedOptions {
  readonly conclusion: string | null;
  readonly failedAt: string | null;
  readonly durationMs: number | null;
  readonly completedAt: string | null;
}

const completedLine = ({ completedAt, conclusion, durationMs, failedAt }: CompletedOptions) =>
  lineOf(
    [
      Match.value(conclusion).pipe(
        Match.when("success", () =>
          segment(
            durationMs === null ? "Finished" : `Finished in ${durationLabel(durationMs)}`,
            "success",
          ),
        ),
        Match.when(
          (value) => value !== null && FAILED_CONCLUSIONS.includes(value),
          () => segment(failedAt === null ? "Failed" : `Failed at ${failedAt}`, "failure"),
        ),
        Match.when("cancelled", () => segment("Cancelled", "neutral")),
        Match.when("skipped", () => segment("Skipped", "neutral")),
        Match.when("action_required", () => segment("Needs approval to run", "warning")),
        Match.orElse(() => segment("Finished", "neutral")),
      ),
    ],
    parseTimestamp(completedAt),
  );

const waitingLine = (branch: string | null) =>
  lineOf(
    [
      segment(
        branch === null ? "Waiting to start" : `Waiting to start on ${branch}`,
        "neutral",
        true,
      ),
    ],
    null,
  );

const runningRunLine = (run: GithubRun) => {
  const total = run.totalJobs ?? run.jobs.length;
  const done = run.jobs.filter((job) => job.status === "completed").length;
  const branch = run.headBranch === null ? "" : ` on ${run.headBranch}`;
  const jobs =
    run.jobsUnavailable || total === 0
      ? []
      : [segment(`${done} of ${plural(total, "job")} done`, "progress", true)];

  return lineOf(
    [segment(`${run.workflowName ?? "Checks"} running${branch}…`, "progress", true), ...jobs],
    parseTimestamp(run.startedAt),
  );
};

const runLine = (run: GithubRun) => {
  const failedJob = run.jobs.find(
    (job) => job.conclusion !== null && FAILED_CONCLUSIONS.includes(job.conclusion),
  );

  if (run.status === "in_progress") return runningRunLine(run);
  if (run.status !== "completed" && run.status !== null) return waitingLine(run.headBranch);
  if (run.status === null && run.conclusion === null) return null;

  return completedLine({
    conclusion: run.conclusion,
    failedAt: failedJob === undefined ? null : (failedJob.failedStep ?? failedJob.name),
    durationMs: run.durationMs ?? elapsedMs(run.startedAt, run.completedAt),
    completedAt: run.completedAt,
  });
};

const runningJobLine = (job: GithubJob) => {
  const steps = job.steps ?? [];
  const step = steps.find((candidate) => candidate.status === "in_progress");

  if (step === undefined)
    return lineOf([segment("Running…", "progress", true)], parseTimestamp(job.startedAt));

  return lineOf(
    [
      segment(`Running ${step.name}…`, "progress", true),
      segment(`step ${step.number} of ${steps.length}`, "progress", true),
    ],
    parseTimestamp(job.startedAt),
  );
};

const jobLine = (job: GithubJob) => {
  if (job.status === "in_progress") return runningJobLine(job);
  if (job.status !== "completed" && job.status !== null) return waitingLine(null);
  if (job.status === null && job.conclusion === null) return null;

  return completedLine({
    conclusion: job.conclusion,
    failedAt: job.failedStep,
    durationMs: job.durationMs ?? elapsedMs(job.startedAt, job.completedAt),
    completedAt: job.completedAt,
  });
};

const waitingForReviewText = (reviewers: ReadonlyArray<string>) => {
  const [first, ...rest] = reviewers;

  if (first === undefined) return "Waiting for review";
  if (rest.length === 0) return `Waiting for review from ${first}`;

  return `Waiting for review from ${first} and ${rest.length} more`;
};

const reviewSegment = (pullRequest: GithubPullRequest) => {
  if (pullRequest.draft === true) return segment("Draft", "neutral");

  return Match.value(pullRequest.reviewDecision ?? null).pipe(
    Match.when("changes_requested", () => segment("Changes requested", "warning")),
    Match.when("approved", () => segment("Approved", "success")),
    Match.orElse(() =>
      segment(waitingForReviewText(pullRequest.requestedReviewers ?? []), "neutral"),
    ),
  );
};

const checksSegments = (checks: GithubPullRequest["checks"]) => {
  if (checks === null) return [];
  if (checks.failing > 0) return [segment(`${plural(checks.failing, "check")} failed`, "failure")];
  if (checks.running > 0)
    return [segment(`${plural(checks.running, "check")} running…`, "progress", true)];
  if (checks.total > 0) return [segment("Checks passed", "success")];

  return [];
};

const pullRequestLine = (pullRequest: GithubPullRequest, now: Date) =>
  Match.value(pullRequest.state).pipe(
    Match.when("merged", () =>
      lineOf([segment(`Merged${relativeSuffix(pullRequest.mergedAt, now)}`, "success")], null),
    ),
    Match.when("closed", () =>
      lineOf(
        [segment(`Closed without merging${relativeSuffix(pullRequest.closedAt, now)}`, "neutral")],
        null,
      ),
    ),
    Match.when("open", () =>
      lineOf([reviewSegment(pullRequest), ...checksSegments(pullRequest.checks)], null),
    ),
    Match.exhaustive,
  );

const closedIssueSegment = (issue: GithubIssue, now: Date) =>
  Match.value(issue.stateReason).pipe(
    Match.when("completed", () =>
      segment(`Closed as done${relativeSuffix(issue.closedAt, now)}`, "success"),
    ),
    Match.when("not_planned", () => segment("Closed as not planned", "neutral")),
    Match.when("duplicate", () => segment("Closed as a duplicate", "neutral")),
    Match.orElse(() => segment(`Closed${relativeSuffix(issue.closedAt, now)}`, "neutral")),
  );

const issueLine = (issue: GithubIssue, now: Date) => {
  const [assignee] = issue.assignees ?? [];

  if (issue.state === "closed") return lineOf([closedIssueSegment(issue, now)], null);

  return lineOf(
    [segment(assignee === undefined ? "Open" : `Open, assigned to ${assignee}`, "neutral")],
    null,
  );
};

const dueSegments = (issue: LinearReferenceDetails, now: Date) => {
  const due = parseCalendarDate(issue.dueDate);

  if (due === null) return [];
  if (issue.statusType !== null && CLOSED_LINEAR_STATUS_TYPES.includes(issue.statusType)) return [];

  const days = daysBetween(now, due);

  if (days < 0) return [segment(`Overdue by ${plural(-days, "day")}`, "warning")];
  if (days === 0) return [segment("Due today", "neutral")];
  if (days === 1) return [segment("Due tomorrow", "neutral")];
  if (days <= 7) return [segment(`Due in ${days} days`, "neutral")];

  return [];
};

const linearIssueLine = (issue: LinearReferenceDetails, now: Date) => {
  const tone = Match.value(issue.statusType).pipe(
    Match.when("started", (): StateLineTone => "progress"),
    Match.when("completed", (): StateLineTone => "success"),
    Match.orElse((): StateLineTone => "neutral"),
  );
  const cycle = issue.cycle ?? null;
  const context = cycle === null ? issue.project : (cycle.name ?? `Cycle ${cycle.number}`);

  return lineOf(
    [
      ...(issue.status === null ? [] : [segment(issue.status, tone)]),
      segment(issue.assignee ?? "Unassigned", "neutral"),
      ...(context === null ? [] : [segment(context, "neutral")]),
      ...dueSegments(issue, now),
    ],
    null,
  );
};

const targetSegments = (project: LinearProjectDetails, now: Date) => {
  const target = parseCalendarDate(project.targetDate);
  const closed =
    project.state !== null && CLOSED_LINEAR_PROJECT_STATES.includes(project.state.toLowerCase());

  if (target === null) return [];

  const days = daysBetween(now, target);

  if (days >= 0) return [segment(`target ${dateLabel(target, now)}`, "neutral")];
  if (closed) return [];

  return [segment(`${plural(-days, "day")} past target`, "warning")];
};

const linearProjectLine = (project: LinearProjectDetails, now: Date) => {
  const tone = Match.value(project.state?.toLowerCase() ?? null).pipe(
    Match.when("started", (): StateLineTone => "progress"),
    Match.when("completed", (): StateLineTone => "success"),
    Match.orElse((): StateLineTone => "neutral"),
  );

  return lineOf(
    [
      segment(project.state === null ? "Project" : capitalized(project.state), tone),
      ...(project.progress === null ? [] : [segment(percentOf(project.progress), tone)]),
      ...targetSegments(project, now),
    ],
    null,
  );
};

const cyclePercentSegments = (cycle: LinearCycleDetails, tone: StateLineTone) => {
  const counts = cycle.issueCounts;

  if (cycle.progress !== null) return [segment(percentOf(cycle.progress), tone)];
  if (counts !== null && counts.total > 0)
    return [segment(percentOf(counts.completed / counts.total), tone)];

  return [];
};

const cycleCountSegments = (cycle: LinearCycleDetails) => {
  const counts = cycle.issueCounts;

  if (counts === null) return cyclePercentSegments(cycle, "progress");

  return [segment(`${counts.completed} of ${plural(counts.total, "issue")} done`, "progress")];
};

const linearCycleLine = (cycle: LinearCycleDetails, now: Date) => {
  const startsAt = parseTimestamp(cycle.startsAt);
  const endsAt = parseTimestamp(cycle.endsAt);

  if (startsAt !== null && now < startsAt)
    return lineOf([segment(`Starts ${relativeTimeLabel(startsAt, now)}`, "neutral")], null);
  if (endsAt !== null && now >= endsAt)
    return lineOf([segment("Ended", "neutral"), ...cyclePercentSegments(cycle, "neutral")], null);

  const daysLeft = endsAt === null ? null : Math.ceil((endsAt.getTime() - now.getTime()) / DAY_MS);

  return lineOf(
    [
      ...(daysLeft === null ? [] : [segment(`${plural(daysLeft, "day")} left`, "progress")]),
      ...cycleCountSegments(cycle),
    ],
    null,
  );
};

const reintersectPostLine = (post: ReintersectPost, now: Date) =>
  post.decision === null
    ? null
    : lineOf([segment(`Settled${relativeSuffix(post.decision.decidedAt, now)}`, "success")], null);

export const stateLineOf = (details: ExternalReferenceDetails, now: Date) =>
  Match.value(details).pipe(
    Match.when({ provider: "github", kind: "run" }, runLine),
    Match.when({ provider: "github", kind: "job" }, jobLine),
    Match.when({ provider: "github", kind: "pull_request" }, (pullRequest) =>
      pullRequestLine(pullRequest, now),
    ),
    Match.when({ provider: "github", kind: "issue" }, (issue) => issueLine(issue, now)),
    Match.when({ provider: "linear", kind: "project" }, (project) =>
      linearProjectLine(project, now),
    ),
    Match.when({ provider: "linear", kind: "cycle" }, (cycle) => linearCycleLine(cycle, now)),
    Match.when({ provider: "linear" }, (issue) => linearIssueLine(issue, now)),
    Match.when({ provider: "reintersect", kind: "post", access: "full" }, (post) =>
      reintersectPostLine(post, now),
    ),
    Match.orElse(() => null),
  );
