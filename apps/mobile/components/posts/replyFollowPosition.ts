import { sortPathRootId } from "@reintersect/database/ulid";
import { Array, Option } from "effect";

export interface ReplyRow {
  id: string;
  replyId: string | null;
  sortPath: string;
  reply?: { repliesToId: string | null } | null;
}

interface LoadedReplyTailOptions<Row extends ReplyRow> {
  rows: readonly Row[];
  provenEnd: boolean;
  rootId: string | null;
  excludeId?: string;
}

const isReply = (row: ReplyRow) => row.replyId !== null && row.reply != null;

export const loadedReplyTail = <Row extends ReplyRow>({
  rows: loadedRows,
  provenEnd,
  rootId,
  excludeId,
}: LoadedReplyTailOptions<Row>) => {
  const rows = loadedRows.filter((row) => row.replyId !== excludeId);
  if (rootId === null) {
    return provenEnd ? Option.getOrUndefined(Array.findLast(rows, isReply)) : undefined;
  }

  const index = Option.getOrElse(
    Array.findLastIndex(rows, (row) => row.replyId === rootId || row.reply?.repliesToId === rootId),
    () => -1,
  );
  const tail = rows[index];
  if (!(tail && isReply(tail))) return undefined;

  const next = rows[index + 1];
  const boundary =
    next !== undefined && sortPathRootId(next.sortPath) !== sortPathRootId(tail.sortPath);
  return boundary || (index === rows.length - 1 && provenEnd) ? tail : undefined;
};

export interface FollowViewport {
  offset: number;
  top: number;
  bottom: number;
  minOffset: number;
  maxOffset: number;
}

export interface RowSpan {
  start: number;
  end: number;
}

interface ReplyFollowPositionOptions {
  viewport: FollowViewport | undefined;
  span: RowSpan | undefined;
}

export const replyFollowPosition = ({ viewport, span }: ReplyFollowPositionOptions) => {
  if (!(viewport && span)) return undefined;

  const height = Math.max(0, viewport.bottom - viewport.top);
  const offset = Math.max(
    viewport.minOffset,
    Math.min(viewport.offset + span.end - viewport.bottom, viewport.maxOffset),
  );
  const visible =
    (span.start >= viewport.top && span.end <= viewport.bottom) ||
    (span.end - span.start > height && span.start <= viewport.top && span.end >= viewport.bottom);
  return {
    offset,
    visible,
    nearby: visible || Math.abs(offset - viewport.offset) <= height,
  };
};

interface FollowStep {
  destination: { key: string; sortPath: string };
  followingKey: string | null;
  waitingAfter: string | undefined;
  guardSortPath: string | null | undefined;
}

export const shouldFollow = ({
  destination,
  followingKey,
  waitingAfter,
  guardSortPath,
}: FollowStep) =>
  followingKey !== destination.key &&
  (waitingAfter === undefined || destination.sortPath > waitingAfter) &&
  (guardSortPath === undefined ||
    (guardSortPath !== null && destination.sortPath >= guardSortPath));
