import type { TTL } from "@reintersect/database/zero";
import type { PrefetchJob, PrefetchPriority, PreloadHandle, Zero } from "@/lib/prefetch/types";
import { decodeUlidTime } from "@reintersect/database/ulid";
import {
  getCircleMembersCountQuery,
  getHostedCircleFeedPageQuery,
  queries,
} from "@reintersect/zero";
import { teamMemberReadState } from "@reintersect/zero/helpers";
import { ZERO_LIST_PAGE_SIZE } from "@/components/zero/ZeroList";
import { PREFETCH_TTL } from "@/lib/prefetch/types";

export interface PrefetchCircle {
  readonly teamId: string;
  readonly slug: string;
}

interface CircleJobOptions {
  readonly circle: PrefetchCircle;
  readonly chatOn: boolean;
  readonly priority: PrefetchPriority;
}

interface CircleOpenOptions {
  readonly zero: Zero;
  readonly circle: PrefetchCircle;
  readonly chatOn: boolean;
  readonly priority: PrefetchPriority;
}

const surfaceKey = (chatOn: boolean) => (chatOn ? "chat" : "legacy");

const preloadCircleOpen = ({
  zero,
  circle: { teamId, slug },
  chatOn,
  priority,
}: CircleOpenOptions) => {
  const options = { ttl: PREFETCH_TTL[priority] };

  return [
    zero.preload(queries.circles.thisCircle({ circleSlug: slug }), options),
    zero.preload(queries.circles.meMember({ teamSlug: slug }), options),
    zero.preload(queries.connect.forCircle({ teamId }), options),
    zero.preload(getCircleMembersCountQuery({ circleSlug: slug }), options),
    ...(chatOn ? [zero.preload(queries.circleChat.membership({ teamId }), options)] : []),
  ];
};

interface CatchUpOptions {
  readonly zero: Zero;
  readonly circle: PrefetchCircle;
  readonly options: { readonly ttl: TTL };
}

interface CatchUpHold {
  lastSeen: string | null | undefined;
  handle: PreloadHandle | undefined;
}

const preloadCatchUp = ({ zero, circle: { teamId, slug }, options }: CatchUpOptions) => {
  const view = zero.materialize(queries.circles.meMember({ teamSlug: slug }), options);
  const hold: CatchUpHold = { lastSeen: undefined, handle: undefined };
  const unsubscribe = view.addListener((membership) => {
    if (membership === undefined || membership.teamId !== teamId) return;

    const lastSeen = teamMemberReadState(membership).lastSeenActivityId ?? null;
    if (lastSeen === hold.lastSeen) return;

    hold.handle?.cleanup();
    hold.lastSeen = lastSeen;
    hold.handle =
      lastSeen === null
        ? zero.preload(queries.memories.circleCore({ teamId }), options)
        : zero.preload(
            queries.memories.sinceLastLook({ afterMs: decodeUlidTime(lastSeen), teamId }),
            options,
          );
  });

  return {
    cleanup: () => {
      unsubscribe();
      view.destroy();
      hold.handle?.cleanup();
    },
  };
};

export const circleBaseJob = ({ circle, chatOn, priority }: CircleJobOptions) =>
  ({
    key: `circle-base:${circle.teamId}:${circle.slug}:${surfaceKey(chatOn)}`,
    priority,
    run: (zero: Zero) => preloadCircleOpen({ zero, circle, chatOn, priority }),
  }) satisfies PrefetchJob;

export const circleFeedJob = ({ circle, chatOn, priority }: CircleJobOptions) =>
  ({
    key: `circle-feed:${circle.teamId}:${circle.slug}:${surfaceKey(chatOn)}`,
    priority,
    run: (zero: Zero) => {
      const { teamId } = circle;
      const options = { ttl: PREFETCH_TTL[priority] };

      return [
        ...preloadCircleOpen({ zero, circle, chatOn, priority }),
        zero.preload(
          getHostedCircleFeedPageQuery({
            teamId,
            dir: "backward",
            limit: ZERO_LIST_PAGE_SIZE,
            start: null,
          }),
          options,
        ),
        zero.preload(queries.appStreams.forCircle({ teamId }), options),
        zero.preload(queries.teamBookmarks.forCircle({ teamId }), options),
        preloadCatchUp({ zero, circle, options }),
      ];
    },
  }) satisfies PrefetchJob;
