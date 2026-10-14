import type { CardSource } from "./rowSources";
import { Duration } from "effect";

export const LINE_PENDING_WINDOW = Duration.minutes(3);

type LineSource = Pick<CardSource, "whereStands" | "createdAt">;

export const pendingLineDeadline = ({ whereStands, createdAt }: LineSource) =>
  (whereStands?.trim() ?? "").length === 0
    ? createdAt + Duration.toMillis(LINE_PENDING_WINDOW)
    : null;

export const linePending = (row: LineSource, now: number) => {
  const deadline = pendingLineDeadline(row);

  return deadline !== null && now < deadline;
};
