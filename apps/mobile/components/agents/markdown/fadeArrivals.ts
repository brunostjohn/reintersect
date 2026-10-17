import { withArrivals } from "@/lib/agents/streamFade";

interface StampArrivalsOptions {
  readonly arrivals: readonly number[];
  readonly count: number;
  readonly now: number;
}

export const stampArrivals = ({ arrivals, count, now }: StampArrivalsOptions) =>
  withArrivals(arrivals.length > count ? arrivals.slice(0, count) : arrivals, count, now);
