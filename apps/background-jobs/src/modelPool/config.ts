import type { PoolLapse, PoolLapseNotice } from "./types.ts";
import { DateTime, Duration } from "effect";

export const POOL_SWEEP_PAGE_SIZE = 200;

export const POOL_SWEEP_CONCURRENCY = 4;

export const POOL_LAPSE_NOTICE_LOOKBACK = Duration.days(2);

export const poolLapseDay = (failedAt: Date) =>
  DateTime.formatIsoDateUtc(DateTime.unsafeFromDate(failedAt));

export const poolLapseKey = ({ authId, lapsedOn }: PoolLapse) => `pool-${authId}-${lapsedOn}`;

export const poolLapseNoticeKey = (notice: PoolLapseNotice) =>
  `${notice.organizationId}-${poolLapseKey(notice)}`;
