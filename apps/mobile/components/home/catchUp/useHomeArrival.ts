import type { MemberActivityStateFields } from "@reintersect/effect/schema";
import { useQuery } from "@reintersect/database/zero/react";
import {
  homeArrivalChangesAt,
  homeOnArrival,
  homeSinceFor,
  pendingAwayWindow,
} from "@reintersect/effect/schema";
import { queries } from "@reintersect/zero";
import { Option } from "effect";
import { useEffect, useState } from "react";

interface HomeStateRow {
  readonly lastActiveAt: number;
  readonly awayStartedAt?: number | null;
  readonly awayEndedAt?: number | null;
  readonly homeLookedAt?: number | null;
  readonly homeSinceAt?: number | null;
  readonly caughtUpAt?: number | null;
}

const fieldsOf = (row: HomeStateRow): MemberActivityStateFields => ({
  lastActiveAt: row.lastActiveAt,
  awayStartedAt: row.awayStartedAt ?? null,
  awayEndedAt: row.awayEndedAt ?? null,
  homeLookedAt: row.homeLookedAt ?? null,
  homeSinceAt: row.homeSinceAt ?? null,
  caughtUpAt: row.caughtUpAt ?? null,
});

interface HomeArrivalOptions {
  readonly enabled: boolean;
  readonly refreshedAt: number;
}

export const useHomeArrival = ({ enabled, refreshedAt }: HomeArrivalOptions) => {
  const [row, details] = useQuery(enabled && queries.home.state());
  const [checkedAt, setCheckedAt] = useState(Date.now);
  const now = Math.max(checkedAt, refreshedAt);
  const fields = row == null ? null : fieldsOf(row);
  const changesAt = Option.getOrNull(homeArrivalChangesAt(fields, now));

  useEffect(() => {
    if (changesAt === null) return;

    const timer = setTimeout(() => setCheckedAt(Date.now()), Math.max(0, changesAt - Date.now()));

    return () => clearTimeout(timer);
  }, [changesAt]);

  const arrival = homeOnArrival(fields, now);
  const settled = enabled && (row != null || details.type !== "unknown");
  const since = homeSinceFor(arrival, now);
  const awayWindow = Option.getOrNull(pendingAwayWindow(arrival));
  const briefWindowEndedAt =
    awayWindow !== null && awayWindow.endedAt === fields?.awayEndedAt ? awayWindow.endedAt : null;

  const retry = () => {
    if (details.type === "error") details.retry();
  };

  return {
    now,
    settled,
    failed: details.type === "error",
    since,
    awayWindow,
    briefWindowEndedAt,
    retry,
  };
};
