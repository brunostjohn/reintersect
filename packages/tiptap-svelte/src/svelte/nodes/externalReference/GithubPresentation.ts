import type { GithubReferenceDetails } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";

export const githubActionState = (status: string | null, conclusion: string | null) => {
  if (status === "in_progress") return "Running";
  if (status && status !== "completed") return status.replaceAll("_", " ");
  if (conclusion === "success") return "Success";
  if (conclusion === "failure" || conclusion === "timed_out" || conclusion === "startup_failure")
    return "Failed";
  if (conclusion === "cancelled") return "Cancelled";
  if (conclusion === "skipped") return "Skipped";
  if (conclusion) return conclusion.replaceAll("_", " ");

  return m.editor_references_github_status_unavailable();
};

interface GithubPullRequestStateSource {
  readonly state: "open" | "closed" | "merged";
  readonly draft: boolean | null;
}

export const githubPullRequestState = (details: GithubPullRequestStateSource) => {
  if (details.state === "merged") return "Merged";
  if (details.state === "closed") return "Closed";
  if (details.draft) return "Draft";

  return "Open";
};

interface GithubIssueStateSource {
  readonly state: "open" | "closed";
  readonly stateReason: "completed" | "not_planned" | "duplicate" | "reopened" | null;
}

export const githubIssueState = (details: GithubIssueStateSource) => {
  if (details.state === "open") return "Open";
  if (details.stateReason === "not_planned") return m.editor_references_github_issue_not_planned();

  return details.stateReason === "duplicate" ? "Duplicate" : "Closed";
};

export const githubReferenceState = (details: GithubReferenceDetails) => {
  if (details.kind === "pull_request") return githubPullRequestState(details);
  if (details.kind === "issue") return githubIssueState(details);
  if (details.kind === "file") return "File";
  if (details.kind === "repository") return details.archived ? "Archived" : "Repository";
  if (details.kind === "workflow") return details.state?.replaceAll("_", " ") ?? "Workflow";

  return githubActionState(details.status, details.conclusion);
};

export const githubDuration = (durationMs: number | null) => {
  if (durationMs === null) return null;

  const seconds = Math.floor(durationMs / 1000);
  const minutes = Math.floor(seconds / 60);

  if (minutes >= 60)
    return m.editor_references_duration_hours_minutes({
      hours: Math.floor(minutes / 60),
      minutes: minutes % 60,
    });
  if (minutes > 0) return m.common_time_minutes_seconds_compact({ minutes, seconds: seconds % 60 });

  return m.common_time_seconds_compact({ seconds });
};

interface GithubActionTiming {
  status: string | null;
  startedAt: string | null;
  durationMs: number | null;
}

export const githubElapsedDuration = (action: GithubActionTiming, now: number) => {
  if (action.status !== "in_progress") return action.durationMs;

  const startedAt = Date.parse(action.startedAt ?? "");
  return Number.isFinite(startedAt) ? Math.max(0, now - startedAt) : action.durationMs;
};
