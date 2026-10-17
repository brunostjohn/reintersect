import type { ResultType } from "@reintersect/database/zero";
import { Array } from "effect";
import { firstUnreadMessageId } from "@/hooks/dm/dmUnread";

const POSITION_TIME_WIDTH = 20;
const POSITION_TIME_DIGITS = 3;

export interface DmPositionRow {
  readonly id: string;
  readonly createdAt: number;
  readonly fromMemberId: string;
}

export const dmPosition = ({ id, createdAt }: Pick<DmPositionRow, "id" | "createdAt">) =>
  `${createdAt.toFixed(POSITION_TIME_DIGITS).padStart(POSITION_TIME_WIDTH, "0")}:${id}`;

export interface DmUnreadRangeOptions {
  readonly rows: ReadonlyArray<DmPositionRow>;
  readonly unread: number;
  readonly partnerId: string;
  readonly startProven: boolean;
}

export const dmUnreadRange = ({ rows, unread, partnerId, startProven }: DmUnreadRangeOptions) => {
  if (rows.length < unread && !startProven) return null;

  const key = firstUnreadMessageId({ rows, unread, partnerId });
  const index = rows.findIndex(({ id }) => id === key);
  const latest = rows.at(-1);
  if (key === null || index < 0 || latest === undefined) return null;

  const before = rows[index - 1];

  return { after: before === undefined ? "" : dmPosition(before), through: dmPosition(latest) };
};

export interface DmOpeningRead {
  readonly unread: number;
  readonly lastReadMessageId: string | null;
}

interface LastReadRangeOptions {
  readonly rows: ReadonlyArray<DmPositionRow>;
  readonly lastReadMessageId: string | null;
  readonly partnerId: string;
}

const lastReadRange = ({ rows, lastReadMessageId, partnerId }: LastReadRangeOptions) => {
  const index = rows.findIndex(({ id }) => id === lastReadMessageId);
  const lastRead = rows[index];
  const latest = rows.at(-1);
  if (lastRead === undefined || latest === undefined) return undefined;

  const unreadSince = rows.slice(index + 1);
  if (!Array.some(unreadSince, ({ fromMemberId }) => fromMemberId === partnerId)) return undefined;

  return { after: dmPosition(lastRead), through: dmPosition(latest) };
};

export interface OpeningUnreadRangeOptions {
  readonly read: DmOpeningRead | undefined;
  readonly newestFirst: ReadonlyArray<DmPositionRow>;
  readonly seed: ResultType;
  readonly pageSize: number;
  readonly partnerId: string;
}

export const openingUnreadRange = ({
  read,
  newestFirst,
  seed,
  pageSize,
  partnerId,
}: OpeningUnreadRangeOptions) => {
  const partnerWrote = Array.some(newestFirst, ({ fromMemberId }) => fromMemberId === partnerId);
  if (seed === "complete" && !partnerWrote) return null;
  if (read === undefined) return undefined;
  if (read.unread <= 0 || seed === "error") return null;

  const rows = Array.reverse(newestFirst);
  const anchored = lastReadRange({ rows, lastReadMessageId: read.lastReadMessageId, partnerId });
  if (anchored !== undefined) return anchored;
  if (seed !== "complete" && rows.length < read.unread) return undefined;

  return dmUnreadRange({
    rows,
    unread: read.unread,
    partnerId,
    startProven: seed === "complete" && newestFirst.length < pageSize,
  });
};

export const isOpeningRangeSettled = (read: DmOpeningRead | undefined, seed: ResultType) =>
  seed !== "unknown" || (read !== undefined && read.unread <= 0);

export interface CapturedOpeningRead {
  readonly read: DmOpeningRead;
  readonly confirmed: boolean;
}

interface CaptureOpeningReadOptions {
  readonly captured: CapturedOpeningRead | undefined;
  readonly live: DmOpeningRead | undefined;
  readonly confirmed: boolean;
}

export const captureOpeningRead = ({ captured, live, confirmed }: CaptureOpeningReadOptions) => {
  if (live === undefined) return captured;
  if (captured === undefined) return { read: live, confirmed };
  if (captured.confirmed || !confirmed) return captured;

  return {
    read: live.unread > 0 || captured.read.unread <= 0 ? live : captured.read,
    confirmed: true,
  };
};
