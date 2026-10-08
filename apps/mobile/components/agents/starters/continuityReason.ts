import type { ContinuityRow } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Duration, Option, pipe } from "effect";

export interface ContinuityReasonLine {
  readonly label: string | null;
  readonly mono: string | null;
  readonly live: boolean;
}

export interface ContinuityReasonOptions {
  readonly row: ContinuityRow;
  readonly now: number;
}

const AGE_UNITS = [
  {
    size: Duration.toMillis(Duration.weeks(1)),
    label: (weeks: number) => m.mobile_time_weeks_ago({ weeks }),
  },
  {
    size: Duration.toMillis(Duration.days(1)),
    label: (days: number) => m.mobile_time_days_ago({ days }),
  },
  {
    size: Duration.toMillis(Duration.hours(1)),
    label: (hours: number) => m.mobile_time_hours_ago({ hours }),
  },
  {
    size: Duration.toMillis(Duration.minutes(1)),
    label: (minutes: number) => m.mobile_time_minutes_ago({ minutes }),
  },
];

const lastActiveAge = (at: number, now: number) => {
  const elapsed = Math.max(now - at, 0);

  return pipe(
    Array.findFirst(AGE_UNITS, ({ size }) => elapsed >= size),
    Option.match({
      onNone: () => m.common_time_now(),
      onSome: ({ size, label }) => label(Math.floor(elapsed / size)),
    }),
  );
};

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

export const continuityReason = ({ row, now }: ContinuityReasonOptions): ContinuityReasonLine => {
  if (row.reason === "running") {
    return { label: m.agents_continuity_working_now(), mono: pullRequestRef(row), live: true };
  }
  if (row.reason === "failed") {
    return { label: m.agents_status_last_reply_failed(), mono: pullRequestRef(row), live: false };
  }
  if (row.reason === "unreadReply") {
    return {
      label: m.agents_continuity_replied_while_away(),
      mono: pullRequestRef(row),
      live: false,
    };
  }
  if (row.reason === "recent") {
    return {
      label: m.agents_continuity_last_active({ relative: lastActiveAge(row.lastMessageAt, now) }),
      mono: null,
      live: false,
    };
  }

  return { label: todoLabel(row), mono: pullRequestRef(row), live: false };
};
