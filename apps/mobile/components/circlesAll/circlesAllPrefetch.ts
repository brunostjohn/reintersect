import type { PrefetchJob, PrefetchPriority } from "@/lib/prefetch/types";
import type { CircleSignal } from "./circleSignals";
import type { CirclesAllItem } from "./types";
import {
  CIRCLE_DISCOVER_EXCLUDE_MAX,
  CIRCLES_DISCOVER_PAGE_SIZE,
  getCirclesDiscoverPageQuery,
  queries,
} from "@reintersect/zero";
import { Array, Duration } from "effect";
import {
  circleChatOpenTarget,
  isPreloadableChatCircle,
} from "@/components/circleChat/circleChatOpenTarget";
import { circleChatPrefetchJob } from "@/components/circleChat/circleChatPrefetchJobs";
import { PREFETCH_TTL } from "@/lib/prefetch/types";
import { peeksNeedingYou } from "./circleRanking";

const DAY_MS = Duration.toMillis(Duration.days(1));
const DISCOVER_WINDOW_MS = Duration.toMillis(Duration.days(14));

export const discoverSince = (now: number) =>
  Math.floor(now / DAY_MS) * DAY_MS - DISCOVER_WINDOW_MS;

interface DiscoverPageOptions {
  readonly search: string | undefined;
  readonly since: number;
  readonly signals: ReadonlyArray<CircleSignal>;
  readonly limit: number;
}

const discoverExcludedIds = (signals: ReadonlyArray<CircleSignal>) =>
  Array.take(peeksNeedingYou(signals), CIRCLE_DISCOVER_EXCLUDE_MAX);

export const discoverPageQuery = ({ search, since, signals, limit }: DiscoverPageOptions) => {
  const excludeTeamIds = discoverExcludedIds(signals);

  return getCirclesDiscoverPageQuery({
    search,
    since,
    excludeTeamIds: Array.isNonEmptyReadonlyArray(excludeTeamIds) ? excludeTeamIds : undefined,
    dir: "backward",
    limit,
    start: null,
  });
};

export interface CirclesAllTarget {
  readonly signals: ReadonlyArray<CircleSignal>;
  readonly now: number;
  readonly external: boolean;
}

const circlesAllKey = ({ signals, now, external }: CirclesAllTarget) =>
  external
    ? "circles-all:external"
    : `circles-all:all:${discoverSince(now)}:${discoverExcludedIds(signals).join(",")}`;

export const circlesAllPrefetchJob = (
  { signals, now, external }: CirclesAllTarget,
  priority: PrefetchPriority = "intent",
): PrefetchJob => ({
  key: circlesAllKey({ signals, now, external }),
  priority,
  run: (zero) => {
    const options = { ttl: PREFETCH_TTL[priority] };
    const discover = external
      ? []
      : [
          zero.preload(queries.people.myPeople(), options),
          zero.preload(
            discoverPageQuery({
              search: undefined,
              since: discoverSince(now),
              signals,
              limit: CIRCLES_DISCOVER_PAGE_SIZE,
            }),
            options,
          ),
        ];

    return [
      zero.preload(queries.circles.waitingOnMe(), options),
      zero.preload(queries.circles.myUnreadMentions(), options),
      zero.preload(queries.appStreams.mine(), options),
      zero.preload(queries.connect.mine(), options),
      ...discover,
    ];
  },
});

interface CircleItemJobOptions {
  readonly chatEnabled: boolean;
  readonly selecting: boolean;
}

export const circlesAllItemPrefetchJob = (
  item: CirclesAllItem,
  { chatEnabled, selecting }: CircleItemJobOptions,
) =>
  item.kind === "circle" && chatEnabled && !selecting && isPreloadableChatCircle(item.entry.signal)
    ? circleChatPrefetchJob(circleChatOpenTarget(item.entry.signal), "visible")
    : null;
