import { Array, Duration, Option, Order, pipe } from "effect";
import { useEffect, useState } from "react";
import { pendingLineDeadline } from "@/components/chat/model/linePending";

const TICK_MS = Duration.toMillis(Duration.minutes(1));

type LineSource = Parameters<typeof pendingLineDeadline>[0];

const nextDeadline = (rows: ReadonlyArray<LineSource>, now: number) => {
  const upcoming = Array.filterMap(rows, (row) =>
    pipe(
      Option.fromNullable(pendingLineDeadline(row)),
      Option.filter((deadline) => deadline > now),
    ),
  );

  return Array.isNonEmptyReadonlyArray(upcoming) ? Array.min(upcoming, Order.number) : null;
};

export const useViewClock = (rows: ReadonlyArray<LineSource>) => {
  const [now, setNow] = useState(Date.now);
  const deadline = nextDeadline(rows, now);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);

    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (deadline === null) return;

    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, deadline - Date.now()));

    return () => clearTimeout(timer);
  }, [deadline]);

  return now;
};
