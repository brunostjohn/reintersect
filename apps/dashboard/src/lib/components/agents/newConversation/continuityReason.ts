import type { ContinuityRow } from "./engine";
import { m } from "@reintersect/copy/messages";
import { relativeAge } from "@reintersect/ui/relativeAge";

export interface ContinuityReasonLine {
  readonly label: string | null;
  readonly mono: string | null;
  readonly shimmer: boolean;
}

export interface ContinuityReasonOptions {
  readonly row: ContinuityRow;
  readonly waiting: boolean;
  readonly now: number;
}

const todoLabel = (row: ContinuityRow) => {
  if (row.nextTodo !== null) return m.agents_continuity_next_todo({ todo: row.nextTodo });
  if (row.openTodoCount > 0) return m.agents_continuity_todos_left({ count: row.openTodoCount });

  return null;
};

const pullRequestRef = (row: ContinuityRow) =>
  row.pullRequest === null ? null : `${row.pullRequest.fullName} #${row.pullRequest.number}`;

export const pullRequestBadgeLabel = (row: ContinuityRow) => {
  if (row.pullRequest === null) return null;

  return row.pullRequest.state === "draft"
    ? m.agents_continuity_draft_pr()
    : m.agents_continuity_open_pr();
};

export const continuityReason = ({
  row,
  waiting,
  now,
}: ContinuityReasonOptions): ContinuityReasonLine => {
  if (waiting) {
    return {
      label: m.common_status_waiting_for_approval(),
      mono: pullRequestRef(row),
      shimmer: false,
    };
  }
  if (row.reason === "running") {
    return { label: m.agents_continuity_working_now(), mono: pullRequestRef(row), shimmer: true };
  }
  if (row.reason === "failed") {
    return {
      label: m.agents_status_last_reply_failed(),
      mono: pullRequestRef(row),
      shimmer: false,
    };
  }
  if (row.reason === "unreadReply") {
    return {
      label: m.agents_continuity_replied_while_away(),
      mono: pullRequestRef(row),
      shimmer: false,
    };
  }
  if (row.reason === "recent") {
    const relative = relativeAge(row.lastMessageAt, now);

    return { label: m.agents_continuity_last_active({ relative }), mono: null, shimmer: false };
  }

  return { label: todoLabel(row), mono: pullRequestRef(row), shimmer: false };
};
