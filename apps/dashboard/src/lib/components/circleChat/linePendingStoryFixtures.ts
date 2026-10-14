import type { CardSource } from "./rowSources";

export type LineStoryState = "pending" | "expired";

interface DescribingOptions {
  readonly describing: LineStoryState;
  readonly now: number;
}

const STARTED_AGO_MS: Record<LineStoryState, number> = {
  pending: 45_000,
  expired: 10 * 60_000,
};

const LAST_MESSAGE_AGO_MS = 30_000;

export const describingRow = <Row extends Pick<CardSource, "whereStands" | "createdAt">>(
  row: Row,
  { describing, now }: DescribingOptions,
) => ({
  ...row,
  whereStands: null,
  createdAt: now - STARTED_AGO_MS[describing],
  lastMessageAt: now - LAST_MESSAGE_AGO_MS,
});
