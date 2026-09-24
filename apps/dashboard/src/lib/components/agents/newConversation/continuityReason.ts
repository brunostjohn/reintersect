import type { ContinuityRow } from "./engine";
import { relativeAge } from "@reintersect/ui/relativeAge";
import { pluralize } from "$lib/components/agents/parts/sentence";

export interface ContinuityReasonLine {
  readonly label: string | null;
  readonly mono: string | null;
  readonly shimmer: boolean;
}

export interface ContinuityReasonOptions {
  readonly row: ContinuityRow;
  readonly now: number;
}

const todoLabel = (row: ContinuityRow) => {
  if (row.nextTodo !== null) return `Next · ${row.nextTodo}`;
  if (row.openTodoCount > 0) return `${pluralize(row.openTodoCount, "todo")} left`;

  return null;
};

const pullRequestRef = (row: ContinuityRow) =>
  row.pullRequest === null ? null : `${row.pullRequest.fullName} #${row.pullRequest.number}`;

export const pullRequestBadgeLabel = (row: ContinuityRow) => {
  if (row.pullRequest === null) return null;

  return row.pullRequest.state === "draft" ? "Draft PR" : "Open PR";
};

export const continuityReason = ({ row, now }: ContinuityReasonOptions): ContinuityReasonLine => {
  if (row.reason === "running") {
    return { label: "Working now", mono: pullRequestRef(row), shimmer: true };
  }
  if (row.reason === "failed") {
    return { label: "Last reply failed", mono: pullRequestRef(row), shimmer: false };
  }
  if (row.reason === "unreadReply") {
    return { label: "Replied while you were away", mono: pullRequestRef(row), shimmer: false };
  }
  if (row.reason === "recent") {
    const relative = relativeAge(row.lastMessageAt, now);

    return { label: `Last active ${relative}`, mono: null, shimmer: false };
  }

  return { label: todoLabel(row), mono: pullRequestRef(row), shimmer: false };
};
